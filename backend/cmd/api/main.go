package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/joho/godotenv"

	"cloudops/backend/internal/aiagent"
	"cloudops/backend/internal/auth"
	"cloudops/backend/internal/database"
	"cloudops/backend/internal/incidents"
	"cloudops/backend/internal/monitoring"
	"cloudops/backend/internal/users"
)

func main() {
	// Cargar variables de entorno
	if err := godotenv.Load("../.env"); err != nil {
		if err := godotenv.Load(".env"); err != nil {
			log.Println("No se encontro .env; usando variables del sistema")
		}
	}

	ctx := context.Background()

	// Conectar PostgreSQL
	db, err := database.NewPool(ctx)
	if err != nil {
		log.Fatalf("Error conectando a PostgreSQL: %v", err)
	}
	defer db.Close()

	log.Println("Conexion con PostgreSQL establecida")

	mux := http.NewServeMux()

	// Endpoint de salud
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"ok","service":"cloudops-api"}`))
	})

	// Disponibilidad de PostgreSQL
	mux.HandleFunc("GET /api/ready", func(w http.ResponseWriter, r *http.Request) {
		if err := db.Ping(r.Context()); err != nil {
			http.Error(w, `{"status":"error","database":"disconnected"}`,
				http.StatusServiceUnavailable)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ready","database":"connected"}`))
	})

	// Registrar autenticacion
	authHandler := auth.NewHandler(db)
	authHandler.RegisterRoutes(mux)
	// Administracion de usuarios: acceso exclusivo para administradores.
	userHandler := users.NewHandler(db)
	userMux := http.NewServeMux()
	userHandler.RegisterRoutes(userMux)
	userAccess := authHandler.RequireAuth(
		authHandler.RequireRole("admin")(userMux),
	)
	mux.Handle("/api/admin/users", userAccess)
	mux.Handle("/api/admin/users/", userAccess)

	// Monitoreo de infraestructura: solo administradores y técnicos.
	monitorHandler := monitoring.NewHandler(db)
	monitorHandler.Start(ctx)
	monitorMux := http.NewServeMux()
	monitorHandler.RegisterRoutes(monitorMux)
	monitorAccess := authHandler.RequireAuth(
		authHandler.RequireRole("admin", "technician")(monitorMux),
	)
	mux.Handle("/api/monitoring/", monitorAccess)

	// Registrar rutas de incidentes
	incidentHandler := incidents.NewHandler(db)
	incidentMux := http.NewServeMux()
	incidentHandler.RegisterRoutes(incidentMux)

	// Proteger todos los endpoints de incidentes
	incidentAccess := authHandler.RequireAuth(http.HandlerFunc(
		func(w http.ResponseWriter, r *http.Request) {

			// Eliminar incidentes: solo administrador
			if r.Method == http.MethodDelete {
				authHandler.RequireRole("admin")(incidentMux).
					ServeHTTP(w, r)
				return
			}

			// Operaciones restantes: administrador o tecnico
			authHandler.RequireRole("admin", "technician")(incidentMux).
				ServeHTTP(w, r)
		},
	))

	mux.Handle("/api/incidents", incidentAccess)
	mux.Handle("/api/incidents/", incidentAccess)
	// Agente de inteligencia artificial: informes de incidentes.
	aiHandler := aiagent.NewHandler(db)
	aiMux := http.NewServeMux()
	aiHandler.RegisterRoutes(aiMux)
	aiAccess := authHandler.RequireAuth(
		authHandler.RequireRole("admin", "technician")(aiMux),
	)
	mux.Handle("/api/ai/", aiAccess)

	// Configuracion del servidor
	port := os.Getenv("API_PORT")
	if port == "" {
		port = "8080"
	}

	host := os.Getenv("API_HOST")
	if host == "" {
		host = "127.0.0.1"
	}

	server := &http.Server{
		Addr:              host + ":" + port,
		Handler:           corsMiddleware(mux),
		ReadHeaderTimeout: 5 * time.Second,
	}

	log.Printf("CloudOps API escuchando en %s:%s", host, port)

	if err := server.ListenAndServe(); err != nil &&
		err != http.ErrServerClosed {
		log.Fatalf("Error iniciando servidor: %v", err)
	}
}

// CORS para React y sesiones mediante cookies
func corsMiddleware(next http.Handler) http.Handler {
	allowedOrigins := map[string]bool{
		"http://localhost:5173": true,
		"http://127.0.0.1:5173": true,
		"http://localhost:5174": true,
		"http://127.0.0.1:5174": true,
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")

		if allowedOrigins[origin] {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Access-Control-Allow-Credentials", "true")
			w.Header().Add("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Methods",
				"GET, POST, PUT, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers",
				"Content-Type, Authorization, X-CSRF-Token")
		}

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}

		next.ServeHTTP(w, r)
	})
}
