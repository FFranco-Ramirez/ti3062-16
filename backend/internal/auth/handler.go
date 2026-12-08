package auth

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"io"
	"net/http"
	"os"
	"strings"
	"time"
)

const sessionCookieName = "cloudops_session"

type AuthUser struct {
	ID       int64  `json:"id"`
	FullName string `json:"full_name"`
	Email    string `json:"email"`
	Role     string `json:"role"`
}
type loginInput struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}
type Handler struct {
	db              *pgxpool.Pool
	cookieSecure    bool
	sessionDuration time.Duration
}
type sessionContext struct {
	User      AuthUser
	CSRFToken string
	TokenHash string
}
type sessionContextKey struct{}

func NewHandler(db *pgxpool.Pool) *Handler {
	return &Handler{
		db:              db,
		cookieSecure:    strings.EqualFold(os.Getenv("COOKIE_SECURE"), "true"),
		sessionDuration: 8 * time.Hour,
	}
}
func (h *Handler) RegisterRoutes(mux *http.ServeMux) {
	mux.HandleFunc("POST /api/auth/login", h.login)
	mux.Handle("GET /api/auth/me",
		h.RequireAuth(http.HandlerFunc(h.me)))
	mux.Handle("POST /api/auth/logout",
		h.RequireAuth(http.HandlerFunc(h.logout)))
}
func decodeLoginJSON(w http.ResponseWriter, r *http.Request, dst any) error {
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
func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}
func writeAuthError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
func generateToken() (string, error) {
	data := make([]byte, 32)
	if _, err := rand.Read(data); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(data), nil
}
func hashToken(token string) string {
	hash := sha256.Sum256([]byte(token))
	return hex.EncodeToString(hash[:])
}
func (h *Handler) setCookie(w http.ResponseWriter, token string, expires time.Time) {
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    token,
		Path:     "/api",
		HttpOnly: true,
		Secure:   h.cookieSecure,
		SameSite: http.SameSiteLaxMode,
		Expires:  expires,
		MaxAge:   int(time.Until(expires).Seconds()),
	})
}
func (h *Handler) clearCookie(w http.ResponseWriter) {
	http.SetCookie(w, &http.Cookie{
		Name:     sessionCookieName,
		Value:    "",
		Path:     "/api",
		HttpOnly: true,
		Secure:   h.cookieSecure,
		SameSite: http.SameSiteLaxMode,
		MaxAge:   -1,
	})
}

// POST /api/auth/login
func (h *Handler) login(w http.ResponseWriter, r *http.Request) {
	var input loginInput
	if err := decodeLoginJSON(w, r, &input); err != nil {
		writeAuthError(w, http.StatusBadRequest, "JSON invalido")
		return
	}
	input.Email = strings.ToLower(strings.TrimSpace(input.Email))
	if input.Email == "" || input.Password == "" {
		writeAuthError(w, http.StatusBadRequest, "Correo y contraseña son obligatorios")
		return
	}
	var user AuthUser
	var passwordHash string
	err := h.db.QueryRow(r.Context(), `
        SELECT id, full_name, email, role, password_hash
        FROM users
        WHERE LOWER(email) = $1 AND is_active = TRUE
    `, input.Email).Scan(
		&user.ID,
		&user.FullName,
		&user.Email,
		&user.Role,
		&passwordHash,
	)
	if errors.Is(err, pgx.ErrNoRows) || (err == nil && !VerifyPassword(input.Password, passwordHash)) {
		writeAuthError(w, http.StatusUnauthorized, "Credenciales incorrectas")
		return
	}
	if err != nil {
		writeAuthError(w, http.StatusInternalServerError, "Error de autenticacion")
		return
	}
	token, err := generateToken()
	if err != nil {
		writeAuthError(w, http.StatusInternalServerError, "No se pudo crear la sesion")
		return
	}
	csrfToken, err := generateToken()
	if err != nil {
		writeAuthError(w, http.StatusInternalServerError, "No se pudo crear la sesion")
		return
	}
	expiresAt := time.Now().UTC().Add(h.sessionDuration)
	userAgent := r.UserAgent()
	if len(userAgent) > 512 {
		userAgent = userAgent[:512]
	}
	_, err = h.db.Exec(r.Context(), `
        INSERT INTO user_sessions (
            user_id, token_hash, csrf_token, expires_at, user_agent
        )
        VALUES ($1, $2, $3, $4, $5)
    `,
		user.ID,
		hashToken(token),
		csrfToken,
		expiresAt,
		userAgent,
	)
	if err != nil {
		writeAuthError(w, http.StatusInternalServerError, "No se pudo guardar la sesion")
		return
	}
	h.setCookie(w, token, expiresAt)
	writeJSON(w, http.StatusOK, map[string]any{
		"message":    "Sesion iniciada correctamente",
		"user":       user,
		"csrf_token": csrfToken,
	})
}

// Middleware: verifica identidad y protege las operaciones contra CSRF.
func (h *Handler) RequireAuth(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		cookie, err := r.Cookie(sessionCookieName)
		if err != nil || cookie.Value == "" {
			writeAuthError(w, http.StatusUnauthorized, "Autenticacion requerida")
			return
		}
		tokenHash := hashToken(cookie.Value)
		var session sessionContext
		err = h.db.QueryRow(r.Context(), `
            SELECT u.id, u.full_name, u.email, u.role, s.csrf_token
            FROM user_sessions s
            INNER JOIN users u ON u.id = s.user_id
            WHERE s.token_hash = $1
              AND s.expires_at > NOW()
              AND u.is_active = TRUE
        `, tokenHash).Scan(
			&session.User.ID,
			&session.User.FullName,
			&session.User.Email,
			&session.User.Role,
			&session.CSRFToken,
		)
		if errors.Is(err, pgx.ErrNoRows) {
			writeAuthError(w, http.StatusUnauthorized, "Sesion invalida o vencida")
			return
		}
		if err != nil {
			writeAuthError(w, http.StatusInternalServerError, "Error verificando sesion")
			return
		}
		session.TokenHash = tokenHash
		if r.Method != http.MethodGet &&
			r.Method != http.MethodHead &&
			r.Method != http.MethodOptions {
			provided := r.Header.Get("X-CSRF-Token")
			if subtle.ConstantTimeCompare(
				[]byte(provided),
				[]byte(session.CSRFToken),
			) != 1 {
				writeAuthError(w, http.StatusForbidden, "Token CSRF invalido")
				return
			}
		}
		ctx := context.WithValue(r.Context(), sessionContextKey{}, session)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
}

// Middleware: permite restringir rutas por rol.
func (h *Handler) RequireRole(roles ...string) func(http.Handler) http.Handler {
	allowed := make(map[string]bool)
	for _, role := range roles {
		allowed[role] = true
	}
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			session, ok := r.Context().Value(sessionContextKey{}).(sessionContext)
			if !ok {
				writeAuthError(w, http.StatusUnauthorized, "Autenticacion requerida")
				return
			}
			if !allowed[session.User.Role] {
				writeAuthError(w, http.StatusForbidden, "Permisos insuficientes")
				return
			}
			next.ServeHTTP(w, r)
		})
	}
}
func UserFromContext(ctx context.Context) (AuthUser, bool) {
	session, ok := ctx.Value(sessionContextKey{}).(sessionContext)
	return session.User, ok
}

// GET /api/auth/me
func (h *Handler) me(w http.ResponseWriter, r *http.Request) {
	session := r.Context().Value(sessionContextKey{}).(sessionContext)
	writeJSON(w, http.StatusOK, map[string]any{
		"user":       session.User,
		"csrf_token": session.CSRFToken,
	})
}

// POST /api/auth/logout
func (h *Handler) logout(w http.ResponseWriter, r *http.Request) {
	session := r.Context().Value(sessionContextKey{}).(sessionContext)
	_, err := h.db.Exec(r.Context(), `
        DELETE FROM user_sessions
        WHERE token_hash = $1
    `, session.TokenHash)
	if err != nil {
		writeAuthError(w, http.StatusInternalServerError, "No se pudo cerrar la sesion")
		return
	}
	h.clearCookie(w)
	w.WriteHeader(http.StatusNoContent)
}
