package main

import (
	"bufio"
	"context"
	"crypto/subtle"
	"fmt"
	"log"
	"net/mail"
	"os"
	"strings"
	"unicode/utf8"

	"github.com/joho/godotenv"
	"golang.org/x/term"

	"cloudops/backend/internal/auth"
	"cloudops/backend/internal/database"
)

func main() {
	if err := run(); err != nil {
		log.Fatal(err)
	}
}

func run() error {
	if err := godotenv.Load("../.env"); err != nil {
		if err := godotenv.Load(".env"); err != nil {
			log.Println("No se encontro .env; usando variables del sistema")
		}
	}

	ctx := context.Background()

	db, err := database.NewPool(ctx)
	if err != nil {
		return fmt.Errorf("error conectando a PostgreSQL: %w", err)
	}
	defer db.Close()

	reader := bufio.NewReader(os.Stdin)

	fullName, err := readLine(reader, "Nombre completo: ")
	if err != nil {
		return err
	}

	if fullName == "" || utf8.RuneCountInString(fullName) > 120 {
		return fmt.Errorf("nombre invalido")
	}

	email, err := readLine(reader, "Correo electronico: ")
	if err != nil {
		return err
	}

	email = strings.ToLower(strings.TrimSpace(email))

	parsed, err := mail.ParseAddress(email)
	if err != nil || parsed.Address != email || len(email) > 255 {
		return fmt.Errorf("correo electronico invalido")
	}

	tx, err := db.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var adminExists bool

	err = tx.QueryRow(ctx, `
		SELECT EXISTS (
			SELECT 1 FROM users WHERE role = 'admin'
		)
	`).Scan(&adminExists)

	if err != nil {
		return err
	}

	if adminExists {
		return fmt.Errorf("ya existe un administrador; inicializacion cancelada")
	}

	fmt.Print("Contrasena (minimo 12 caracteres, no se mostrara): ")
	password, err := term.ReadPassword(int(os.Stdin.Fd()))
	fmt.Println()

	if err != nil {
		return fmt.Errorf("no se pudo leer la contrasena: %w", err)
	}
	defer clearBytes(password)

	if utf8.RuneCount(password) < 12 || len(password) > 72 {
		return fmt.Errorf("la contrasena debe tener al menos 12 caracteres y maximo 72 bytes")
	}

	fmt.Print("Confirma la contrasena: ")
	confirm, err := term.ReadPassword(int(os.Stdin.Fd()))
	fmt.Println()

	if err != nil {
		return err
	}
	defer clearBytes(confirm)

	if subtle.ConstantTimeCompare(password, confirm) != 1 {
		return fmt.Errorf("las contrasenas no coinciden")
	}

	passwordHash, err := auth.HashPassword(string(password))
	if err != nil {
		return fmt.Errorf("error generando hash: %w", err)
	}

	var userID int64

	err = tx.QueryRow(ctx, `
		INSERT INTO users (
			full_name,
			email,
			password_hash,
			role,
			is_active
		)
		VALUES ($1, $2, $3, 'admin', TRUE)
		RETURNING id
	`,
		fullName,
		email,
		passwordHash,
	).Scan(&userID)

	if err != nil {
		return fmt.Errorf("error creando administrador: %w", err)
	}

	if err := tx.Commit(ctx); err != nil {
		return err
	}

	fmt.Println()
	fmt.Println("ADMINISTRADOR CREADO CORRECTAMENTE")
	fmt.Println("ID:", userID)
	fmt.Println("Nombre:", fullName)
	fmt.Println("Correo:", email)
	fmt.Println("Rol: admin")

	return nil
}

func readLine(reader *bufio.Reader, prompt string) (string, error) {
	fmt.Print(prompt)
	value, err := reader.ReadString('\n')
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(value), nil
}

func clearBytes(value []byte) {
	for i := range value {
		value[i] = 0
	}
}
