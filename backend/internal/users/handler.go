package users

import (
	"cloudops/backend/internal/auth"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/mail"
	"strconv"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type Handler struct {
	db *pgxpool.Pool
}
type User struct {
	ID        int64     `json:"id"`
	FullName  string    `json:"full_name"`
	Email     string    `json:"email"`
	Role      string    `json:"role"`
	IsActive  bool      `json:"is_active"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}
type createInput struct {
	FullName string `json:"full_name"`
	Email    string `json:"email"`
	Password string `json:"password"`
	Role     string `json:"role"`
}
type updateInput struct {
	FullName string `json:"full_name"`
	Email    string `json:"email"`
	Password string `json:"password"`
	Role     string `json:"role"`
	IsActive *bool  `json:"is_active"`
}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{db: db}
}
func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/admin/users", h.list)
	mux.HandleFunc("POST /api/admin/users", h.create)
	mux.HandleFunc("PUT /api/admin/users/{id}", h.update)
	mux.HandleFunc("DELETE /api/admin/users/{id}", h.deactivate)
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
		return errors.New("JSON invalido")
	}
	return nil
}
func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}
func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
func validRole(role string) bool {
	return role == "admin" || role == "technician"
}
func validEmail(email string) bool {
	parsed, err := mail.ParseAddress(email)
	return err == nil && parsed.Address == email
}
func duplicateEmail(err error) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505"
}
func parseID(r *http.Request) (int64, error) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		return 0, errors.New("ID de usuario invalido")
	}
	return id, nil
}
func (h *Handler) get(ctx interface {
	Done() <-chan struct{}
	Err() error
	Value(any) any
	Deadline() (time.Time, bool)
}, id int64) (User, error) {
	var user User
	err := h.db.QueryRow(ctx, `
SELECT id, full_name, email, role, is_active, created_at, updated_at
FROM users WHERE id = $1
`, id).Scan(
		&user.ID,
		&user.FullName,
		&user.Email,
		&user.Role,
		&user.IsActive,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	return user, err
}
func (h *Handler) list(w http.ResponseWriter, r *http.Request) {
	rows, err := h.db.Query(r.Context(), `
SELECT id, full_name, email, role, is_active, created_at, updated_at
FROM users
ORDER BY created_at DESC
`)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "No se pudieron consultar los usuarios")
		return
	}
	defer rows.Close()
	items := make([]User, 0)
	for rows.Next() {
		var user User
		if err := rows.Scan(
			&user.ID,
			&user.FullName,
			&user.Email,
			&user.Role,
			&user.IsActive,
			&user.CreatedAt,
			&user.UpdatedAt,
		); err != nil {
			writeError(w, http.StatusInternalServerError, "Error leyendo usuarios")
			return
		}
		items = append(items, user)
	}
	if err := rows.Err(); err != nil {
		writeError(w, http.StatusInternalServerError, "Error leyendo resultados")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"count": len(items),
		"items": items,
	})
}
func (h *Handler) create(w http.ResponseWriter, r *http.Request) {
	var input createInput
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, http.StatusBadRequest, "JSON invalido")
		return
	}
	input.FullName = strings.TrimSpace(input.FullName)
	input.Email = strings.ToLower(strings.TrimSpace(input.Email))
	input.Role = strings.TrimSpace(input.Role)
	if input.Role == "" {
		input.Role = "technician"
	}
	if input.FullName == "" || len(input.FullName) > 120 {
		writeError(w, http.StatusBadRequest, "Nombre invalido")
		return
	}
	if len(input.Email) > 255 || !validEmail(input.Email) {
		writeError(w, http.StatusBadRequest, "Correo electronico invalido")
		return
	}
	if !validRole(input.Role) {
		writeError(w, http.StatusBadRequest, "Rol invalido")
		return
	}
	if len(input.Password) < 12 || len([]byte(input.Password)) > 72 {
		writeError(w, http.StatusBadRequest, "La contrasena debe tener entre 12 y 72 bytes")
		return
	}
	hash, err := auth.HashPassword(input.Password)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "No se pudo proteger la contrasena")
		return
	}
	var user User
	err = h.db.QueryRow(r.Context(), `
INSERT INTO users (full_name, email, password_hash, role)
VALUES ($1, $2, $3, $4)
RETURNING id, full_name, email, role, is_active, created_at, updated_at
`, input.FullName, input.Email, hash, input.Role).Scan(
		&user.ID,
		&user.FullName,
		&user.Email,
		&user.Role,
		&user.IsActive,
		&user.CreatedAt,
		&user.UpdatedAt,
	)
	if duplicateEmail(err) {
		writeError(w, http.StatusConflict, "Ese correo ya esta registrado")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "No se pudo crear el usuario")
		return
	}
	writeJSON(w, http.StatusCreated, user)
}
func (h *Handler) ensureAdminRemains(
	r *http.Request,
	previous User,
	nextRole string,
	nextActive bool,
) error {
	if previous.Role != "admin" || !previous.IsActive ||
		(nextRole == "admin" && nextActive) {
		return nil
	}
	var count int
	err := h.db.QueryRow(r.Context(), `
        SELECT COUNT(*) FROM users
        WHERE role = 'admin' AND is_active = TRUE
    `).Scan(&count)
	if err != nil {
		return err
	}
	if count <= 1 {
		return errors.New("No se puede quitar o desactivar al ultimo administrador activo")
	}
	return nil
}
func (h *Handler) update(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	var input updateInput
	if err := decodeJSON(w, r, &input); err != nil {
		writeError(w, http.StatusBadRequest, "JSON invalido")
		return
	}
	current, err := h.get(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "Usuario no encontrado")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "No se pudo consultar el usuario")
		return
	}
	previous := current

	if input.FullName != "" {
		current.FullName = strings.TrimSpace(input.FullName)
	}
	if input.Email != "" {
		current.Email = strings.ToLower(strings.TrimSpace(input.Email))
	}
	if input.Role != "" {
		current.Role = strings.TrimSpace(input.Role)
	}
	if input.IsActive != nil {
		current.IsActive = *input.IsActive
	}
	if current.FullName == "" || len(current.FullName) > 120 {
		writeError(w, http.StatusBadRequest, "Nombre invalido")
		return
	}
	if len(current.Email) > 255 || !validEmail(current.Email) {
		writeError(w, http.StatusBadRequest, "Correo invalido")
		return
	}
	if !validRole(current.Role) {
		writeError(w, http.StatusBadRequest, "Rol invalido")
		return
	}
	actor, _ := auth.UserFromContext(r.Context())
	if actor.ID == id && (current.Role != "admin" || !current.IsActive) {
		writeError(w, http.StatusConflict, "No puedes quitarte tus propios permisos de administrador")
		return
	}
	if err := h.ensureAdminRemains(r, previous, current.Role, current.IsActive); err != nil {
		writeError(w, http.StatusConflict, err.Error())
		return
	}
	passwordHash := ""
	if input.Password != "" {
		if len(input.Password) < 12 || len([]byte(input.Password)) > 72 {
			writeError(w, http.StatusBadRequest, "La contrasena debe tener entre 12 y 72 bytes")
			return
		}
		passwordHash, err = auth.HashPassword(input.Password)
		if err != nil {
			writeError(w, http.StatusInternalServerError, "No se pudo proteger la contrasena")
			return
		}
	}
	var updated User
	err = h.db.QueryRow(r.Context(), `
UPDATE users
SET full_name = $2,
email = $3,
role = $4,
is_active = $5,
password_hash = CASE
WHEN $6::text = '' THEN password_hash
ELSE $6::text
END,
updated_at = NOW()
WHERE id = $1
RETURNING id, full_name, email, role, is_active, created_at, updated_at
`,
		id,
		current.FullName,
		current.Email,
		current.Role,
		current.IsActive,
		passwordHash,
	).Scan(
		&updated.ID,
		&updated.FullName,
		&updated.Email,
		&updated.Role,
		&updated.IsActive,
		&updated.CreatedAt,
		&updated.UpdatedAt,
	)
	if duplicateEmail(err) {
		writeError(w, http.StatusConflict, "Ese correo ya esta registrado")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "No se pudo actualizar el usuario")
		return
	}
	if !updated.IsActive {
		_, _ = h.db.Exec(r.Context(),
			`DELETE FROM user_sessions WHERE user_id = $1`, id)
	}
	writeJSON(w, http.StatusOK, updated)
}
func (h *Handler) deactivate(w http.ResponseWriter, r *http.Request) {
	id, err := parseID(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	current, err := h.get(r.Context(), id)
	if errors.Is(err, pgx.ErrNoRows) {
		writeError(w, http.StatusNotFound, "Usuario no encontrado")
		return
	}
	if err != nil {
		writeError(w, http.StatusInternalServerError, "No se pudo consultar el usuario")
		return
	}
	actor, _ := auth.UserFromContext(r.Context())
	if actor.ID == id {
		writeError(w, http.StatusConflict, "No puedes desactivar tu propia cuenta")
		return
	}
	if err := h.ensureAdminRemains(r, current, current.Role, false); err != nil {
		writeError(w, http.StatusConflict, err.Error())
		return
	}
	_, err = h.db.Exec(r.Context(), `
UPDATE users
SET is_active = FALSE, updated_at = NOW()
WHERE id = $1
`, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "No se pudo desactivar el usuario")
		return
	}
	_, err = h.db.Exec(r.Context(),
		`DELETE FROM user_sessions WHERE user_id = $1`, id)
	if err != nil {
		writeError(w, http.StatusInternalServerError, "Usuario desactivado, pero no se pudieron revocar sus sesiones")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":     id,
		"status": "deactivated",
	})
}
