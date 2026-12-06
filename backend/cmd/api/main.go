package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/joho/godotenv"

	"cloudops/backend/internal/database"
	"cloudops/backend/internal/incidents"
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

	// Crear enrutador HTTP
	mux := http.NewServeMux()

	// Endpoint de salud
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(`{"status":"ok","service":"cloudops-api"}`))
	})

	// Endpoint de disponibilidad de PostgreSQL
	mux.HandleFunc("GET /api/ready", func(w http.ResponseWriter, r *http.Request) {
		if err := db.Ping(r.Context()); err != nil {
			http.Error(w, `{"status":"error","database":"disconnected"}`,
				http.StatusServiceUnavailable)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"status":"ready","database":"connected"}`))
	})

	// Registrar endpoints de incidentes
	incidentHandler := incidents.NewHandler(db)
	incidentHandler.RegisterRoutes(mux)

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

// CORS para permitir la comunicacion con React en desarrollo
func corsMiddleware(next http.Handler) http.Handler {
	allowedOrigins := map[string]bool{
		"http://localhost:5173": true,
		"http://127.0.0.1:5173": true,
	}

	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")

		if allowedOrigins[origin] {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Add("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Methods",
				"GET, POST, PUT, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Allow-Headers",
				"Content-Type, Authorization")
		}

		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}

		next.ServeHTTP(w, r)
	})
}
