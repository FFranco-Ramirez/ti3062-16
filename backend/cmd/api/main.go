package main

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/joho/godotenv"

	"cloudops/backend/internal/database"
)

type Response struct {
	Status   string `json:"status"`
	Service  string `json:"service,omitempty"`
	Database string `json:"database,omitempty"`
}

func main() {
	// Cargar variables del archivo .env de la raiz
	if err := godotenv.Load("../.env"); err != nil {
		log.Println("No se encontro .env; usando variables del sistema")
	}

	ctx := context.Background()

	// Conectar con PostgreSQL
	db, err := database.NewPool(ctx)
	if err != nil {
		log.Fatalf("Error conectando a PostgreSQL: %v", err)
	}
	defer db.Close()

	log.Println("Conexion con PostgreSQL establecida")

	mux := http.NewServeMux()

	// Endpoint para comprobar Go
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")

		json.NewEncoder(w).Encode(Response{
			Status:  "ok",
			Service: "cloudops-api",
		})
	})

	// Endpoint para comprobar PostgreSQL
	mux.HandleFunc("GET /api/ready", func(w http.ResponseWriter, r *http.Request) {
		pingCtx, cancel := context.WithTimeout(r.Context(), 3*time.Second)
		defer cancel()

		if err := db.Ping(pingCtx); err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusServiceUnavailable)

			json.NewEncoder(w).Encode(Response{
				Status:   "error",
				Database: "disconnected",
			})
			return
		}

		w.Header().Set("Content-Type", "application/json")

		json.NewEncoder(w).Encode(Response{
			Status:   "ready",
			Database: "connected",
		})
	})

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
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
	}

	log.Printf("CloudOps API escuchando en %s:%s", host, port)

	if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
		log.Fatalf("Error iniciando servidor: %v", err)
	}
}
