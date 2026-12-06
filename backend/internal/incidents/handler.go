package incidents

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
	"github.com/jackc/pgx/v5/pgxpool"
)

const incidentColumns = `
	id, title, description, category, impact, urgency,
	priority, status, reported_by_name, reported_by_email,
	assigned_to_user_id, created_at, updated_at, resolved_at
`

type Handler struct {
	db *pgxpool.Pool
}

type Incident struct {
	ID               int64      `json:"id"`
	Title            string     `json:"title"`
	Description      string     `json:"description"`
	Category         string     `json:"category"`
	Impact           string     `json:"impact"`
	Urgency          string     `json:"urgency"`
	Priority         string     `json:"priority"`
	Status           string     `json:"status"`
	ReportedByName   string     `json:"reported_by_name"`
	ReportedByEmail  string     `json:"reported_by_email,omitempty"`
	AssignedToUserID *int64     `json:"assigned_to_user_id,omitempty"`
	CreatedAt        time.Time  `json:"created_at"`
	UpdatedAt        time.Time  `json:"updated_at"`
	ResolvedAt       *time.Time `json:"resolved_at,omitempty"`
}

type incidentInput struct {
	Title           string `json:"title"`
	Description     string `json:"description"`
	Category        string `json:"category"`
	Impact          string `json:"impact"`
	Urgency         string `json:"urgency"`
	Priority        string `json:"priority"`
	Status          string `json:"status"`
	ReportedByName  string `json:"reported_by_name"`
	ReportedByEmail string `json:"reported_by_email"`
}

type HistoryEntry struct {
	ID             int64           `json:"id"`
	ActorUserID    *int64          `json:"actor_user_id,omitempty"`
	EventType      string          `json:"event_type"`
	Summary        string          `json:"summary,omitempty"`
	PreviousValues json.RawMessage `json:"previous_values,omitempty"`
	NewValues      json.RawMessage `json:"new_values,omitempty"`
	CreatedAt      time.Time       `json:"created_at"`
}

type rowScanner interface {
	Scan(dest ...any) error
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{db: db}
}

func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/incidents", h.create)
	mux.HandleFunc("GET /api/incidents", h.list)
	mux.HandleFunc("GET /api/incidents/{id}/history", h.history)
	mux.HandleFunc("GET /api/incidents/{id}", h.get)
	mux.HandleFunc("PUT /api/incidents/{id}", h.update)
	mux.HandleFunc("DELETE /api/incidents/{id}", h.delete)
}

func decodeJSON(w http.ResponseWriter, r *http.Request, dst any) error {
	r.Body = http.MaxBytesReader(w, r.Body, 1<<20)

	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()

	if err := decoder.Decode(dst); err != nil {
		return err
	}

	var extra any
	if err := decoder.Decode(&extra); err != io.EOF {
		return errors.New("el cuerpo debe contener un solo objeto JSON")
	}

	return nil
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

func parseID(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		return 0, errors.New("identificador invalido")
	}
	return id, nil
}

func normalizeInput(input *incidentInput) {
	input.Title = strings.TrimSpace(input.Title)
	input.Description = strings.TrimSpace(input.Description)
	input.Category = strings.TrimSpace(input.Category)
	input.Impact = strings.TrimSpace(input.Impact)
	input.Urgency = strings.TrimSpace(input.Urgency)
	input.Priority = strings.TrimSpace(input.Priority)
	input.Status = strings.TrimSpace(input.Status)
	input.ReportedByName = strings.TrimSpace(input.ReportedByName)
	input.ReportedByEmail = strings.TrimSpace(input.ReportedByEmail)
}

func validChoice(value string, choices ...string) bool {
	for _, choice := range choices {
		if value == choice {
			return true
		}
	}
	return false
}

func validateInput(input incidentInput, requireStatus bool) error {
	if input.Title == "" || len(input.Title) > 160 {
		return errors.New("el titulo es obligatorio y admite hasta 160 caracteres")
	}

	if input.Description == "" || len(input.Description) > 10000 {
		return errors.New("la descripcion es obligatoria y admite hasta 10000 caracteres")
	}

	if input.Category == "" || len(input.Category) > 60 {
		return errors.New("la categoria es obligatoria y admite hasta 60 caracteres")
	}

	if input.ReportedByName == "" || len(input.ReportedByName) > 120 {
		return errors.New("el nombre del reportante es obligatorio")
	}

	if len(input.ReportedByEmail) > 255 {
		return errors.New("el correo supera el maximo permitido")
	}

	if input.ReportedByEmail != "" &&
		!strings.Contains(input.ReportedByEmail, "@") {
		return errors.New("el correo no tiene un formato valido")
	}

	levels := []string{"low", "medium", "high", "critical"}

	if !validChoice(input.Impact, levels...) {
		return errors.New("impacto invalido")
	}

	if !validChoice(input.Urgency, levels...) {
		return errors.New("urgencia invalida")
	}

	if !validChoice(input.Priority, levels...) {
		return errors.New("prioridad invalida")
	}

	if requireStatus && !validChoice(
		input.Status,
		"new", "assigned", "in_progress", "resolved", "closed",
	) {
		return errors.New("estado invalido")
	}

	return nil
}

func scanIncident(row rowScanner) (Incident, error) {
	var item Incident
	var email pgtype.Text
	var assigned pgtype.Int8
	var resolved pgtype.Timestamptz

	err := row.Scan(
		&item.ID,
		&item.Title,
		&item.Description,
		&item.Category,
		&item.Impact,
		&item.Urgency,
		&item.Priority,
		&item.Status,
		&item.ReportedByName,
		&email,
		&assigned,
		&item.CreatedAt,
		&item.UpdatedAt,
		&resolved,
	)

	if err != nil {
		return Incident{}, err
	}

	if email.Valid {
		item.ReportedByEmail = email.String
	}

	if assigned.Valid {
		value := assigned.Int64
		item.AssignedToUserID = &value
	}

	if resolved.Valid {
		value := resolved.Time
		item.ResolvedAt = &value
	}

	return item, nil
}

func marshalValue(value any) (any, error) {
	if value == nil {
		return nil, nil
	}

	data, err := json.Marshal(value)
	if err != nil {
		return nil, err
	}

	return string(data), nil
}

func recordHistory(
	ctx context.Context,
	tx pgx.Tx,
	incidentID int64,
	eventType string,
	summary string,
	previous any,
	next any,
) error {
	previousJSON, err := marshalValue(previous)
	if err != nil {
		return err
	}

	newJSON, err := marshalValue(next)
	if err != nil {
		return err
	}

	_, err = tx.Exec(ctx, `
		INSERT INTO incident_history (
			incident_id,
			actor_user_id,
			event_type,
			summary,
			previous_values,
			new_values
		)
		VALUES ($1, NULL, $2, $3, $4::jsonb, $5::jsonb)
	`,
		incidentID,
		eventType,
		summary,
		previousJSON,
		newJSON,
	)

	return err
}

func (h *Handler) getActive(
	ctx context.Context,
	tx pgx.Tx,
	id int64,
) (Incident, error) {
	return scanIncident(tx.QueryRow(ctx,
		`SELECT `+incidentColumns+`
		 FROM incidents
		 WHERE id = $1 AND deleted_at IS NULL`,
		id,
	))
}

// POST /api/incidents
func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	var input incidentInput

	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, http.StatusBadRequest, "JSON invalido")
		return
	}

	normalizeInput(&input)

	if err := validateInput(input, false); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	ctx := r.Context()

	tx, err := h.db.Begin(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "no se pudo iniciar la transaccion")
		return
	}
	defer tx.Rollback(ctx)

	created, err := scanIncident(tx.QueryRow(ctx,
		`INSERT INTO incidents (
			title, description, category, impact, urgency,
			priority, status, reported_by_name, reported_by_email
		)
		VALUES ($1, $2, $3, $4, $5, $6, 'new', $7, NULLIF($8, ''))
		RETURNING `+incidentColumns,
		input.Title,
		input.Description,
		input.Category,
		input.Impact,
		input.Urgency,
		input.Priority,
		input.ReportedByName,
		input.ReportedByEmail,
	))

	if err != nil {
		log.Printf("Error creando incidente: %v", err)
		writeError(w, http.StatusInternalServerError, "no se pudo crear el incidente")
		return
	}

	if err := recordHistory(
		ctx, tx, created.ID, "created",
		"Incidente creado mediante la API local",
		nil, created,
	); err != nil {
		log.Printf("Error registrando auditoria: %v", err)
		writeError(w, http.StatusInternalServerError, "no se pudo registrar la auditoria")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		log.Printf("Error confirmando incidente: %v", err)
		writeError(w, http.StatusInternalServerError, "no se pudo confirmar el incidente")
		return
	}

	writeJSON(w, http.StatusCreated, created)
}

// GET /api/incidents
func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	status := r.URL.Query().Get("status")
	priority := r.URL.Query().Get("priority")

	if status != "" && !validChoice(
		status, "new", "assigned", "in_progress", "resolved", "closed",
	) {
		writeError(w, http.StatusBadRequest, "filtro de estado invalido")
		return
	}

	if priority != "" && !validChoice(
		priority, "low", "medium", "high", "critical",
	) {
		writeError(w, http.StatusBadRequest, "filtro de prioridad invalido")
		return
	}

	limit := 50

	if rawLimit := r.URL.Query().Get("limit"); rawLimit != "" {
		value, err := strconv.Atoi(rawLimit)
		if err != nil || value < 1 {
			writeError(w, http.StatusBadRequest, "limite invalido")
			return
		}
		if value > 100 {
			value = 100
		}
		limit = value
	}

	rows, err := h.db.Query(r.Context(),
		`SELECT `+incidentColumns+`
		 FROM incidents
		 WHERE deleted_at IS NULL
		   AND ($1 = '' OR status = $1)
		   AND ($2 = '' OR priority = $2)
		 ORDER BY created_at DESC
		 LIMIT $3`,
		status, priority, limit,
	)

	if err != nil {
		log.Printf("Error consultando incidentes: %v", err)
		writeError(w, http.StatusInternalServerError, "no se pudieron consultar los incidentes")
		return
	}
	defer rows.Close()

	items := make([]Incident, 0)

	for rows.Next() {
		item, err := scanIncident(rows)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "error leyendo incidentes")
			return
		}
		items = append(items, item)
	}

	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "error leyendo resultados")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"items": items,
		"count": len(items),
	})
}

// GET /api/incidents/{id}
func (h *Handler) get(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	item, err := scanIncident(h.db.QueryRow(r.Context(),
		`SELECT `+incidentColumns+`
		 FROM incidents
		 WHERE id = $1 AND deleted_at IS NULL`,
		id,
	))

	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "incidente no encontrado")
		return
	}

	if err != nil {
		log.Printf("Error consultando incidente: %v", err)
		writeError(w, http.StatusInternalServerError, "error consultando incidente")
		return
	}

	writeJSON(w, http.StatusOK, item)
}

// PUT /api/incidents/{id}
func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	var input incidentInput

	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, http.StatusBadRequest, "JSON invalido")
		return
	}

	normalizeInput(&input)

	if err := validateInput(input, true); err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	ctx := r.Context()

	tx, err := h.db.Begin(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "no se pudo iniciar la transaccion")
		return
	}
	defer tx.Rollback(ctx)

	previous, err := h.getActive(ctx, tx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "incidente no encontrado")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "no se pudo consultar el incidente")
		return
	}

	updated, err := scanIncident(tx.QueryRow(ctx,
		`UPDATE incidents
		 SET title = $2,
		     description = $3,
		     category = $4,
		     impact = $5,
		     urgency = $6,
		     priority = $7,
		     status = $8::varchar(20),
		     reported_by_name = $9,
		     reported_by_email = NULLIF($10, ''),
		     updated_at = NOW(),
		     resolved_at = CASE
				WHEN $8::varchar(20) IN ('resolved'::varchar(20), 'closed'::varchar(20))
				THEN COALESCE(resolved_at, NOW())
				ELSE NULL
			END
		 WHERE id = $1 AND deleted_at IS NULL
		 RETURNING `+incidentColumns,
		id,
		input.Title,
		input.Description,
		input.Category,
		input.Impact,
		input.Urgency,
		input.Priority,
		input.Status,
		input.ReportedByName,
		input.ReportedByEmail,
	))

	if err != nil {
		log.Printf("Error actualizando incidente: %v", err)
		writeError(w, http.StatusInternalServerError, "no se pudo actualizar el incidente")
		return
	}

	if err := recordHistory(
		ctx, tx, id, "updated",
		"Incidente actualizado mediante la API local",
		previous, updated,
	); err != nil {
		writeError(w, http.StatusInternalServerError, "no se pudo registrar la auditoria")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		writeError(w, http.StatusInternalServerError, "no se pudo confirmar la actualizacion")
		return
	}

	writeJSON(w, http.StatusOK, updated)
}

// DELETE /api/incidents/{id}
func (h *Handler) delete(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	ctx := r.Context()

	tx, err := h.db.Begin(ctx)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "no se pudo iniciar la transaccion")
		return
	}
	defer tx.Rollback(ctx)

	previous, err := h.getActive(ctx, tx, id)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "incidente no encontrado")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "no se pudo consultar el incidente")
		return
	}

	var deletedAt time.Time
	var updatedAt time.Time

	err = tx.QueryRow(ctx,
		`UPDATE incidents
		 SET deleted_at = NOW(), updated_at = NOW()
		 WHERE id = $1 AND deleted_at IS NULL
		 RETURNING deleted_at, updated_at`,
		id,
	).Scan(&deletedAt, &updatedAt)

	if err != nil {
		writeError(w, http.StatusInternalServerError, "no se pudo eliminar el incidente")
		return
	}

	newValues := map[string]any{
		"deleted_at": deletedAt,
		"updated_at": updatedAt,
	}

	if err := recordHistory(
		ctx, tx, id, "deleted",
		"Incidente eliminado logicamente mediante la API local",
		previous, newValues,
	); err != nil {
		writeError(w, http.StatusInternalServerError, "no se pudo registrar la auditoria")
		return
	}

	if err := tx.Commit(ctx); err != nil {
		writeError(w, http.StatusInternalServerError, "no se pudo confirmar la eliminacion")
		return
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"id":     id,
		"status": "deleted",
	})
}

// GET /api/incidents/{id}/history
func (h *Handler) history(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}

	var exists int64

	err = h.db.QueryRow(r.Context(),
		`SELECT id FROM incidents WHERE id = $1`,
		id,
	).Scan(&exists)

	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "incidente no encontrado")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "no se pudo consultar el incidente")
		return
	}

	rows, err := h.db.Query(r.Context(),
		`SELECT id, actor_user_id, event_type, summary,
		        previous_values::text, new_values::text, created_at
		 FROM incident_history
		 WHERE incident_id = $1
		 ORDER BY created_at DESC`,
		id,
	)

	if err != nil {
		writeError(w, http.StatusInternalServerError, "no se pudo consultar la auditoria")
		return
	}
	defer rows.Close()

	entries := make([]HistoryEntry, 0)

	for rows.Next() {
		var entry HistoryEntry
		var actor pgtype.Int8
		var previous pgtype.Text
		var next pgtype.Text
		var summary pgtype.Text

		err := rows.Scan(
			&entry.ID,
			&actor,
			&entry.EventType,
			&summary,
			&previous,
			&next,
			&entry.CreatedAt,
		)

		if err != nil {
			writeError(w, http.StatusInternalServerError, "error leyendo auditoria")
			return
		}

		if actor.Valid {
			value := actor.Int64
			entry.ActorUserID = &value
		}
		if summary.Valid {
			entry.Summary = summary.String
		}
		if previous.Valid {
			entry.PreviousValues = json.RawMessage(previous.String)
		}
		if next.Valid {
			entry.NewValues = json.RawMessage(next.String)
		}

		entries = append(entries, entry)
	}

	writeJSON(w, http.StatusOK, map[string]any{
		"items": entries,
		"count": len(entries),
	})
}
