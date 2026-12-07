package auth

import (
	"errors"
	"golang.org/x/crypto/bcrypt"
)

// HashPassword genera un hash seguro de la contraseña.
func HashPassword(password string) (string, error) {
	if password == "" {
		return "", errors.New("la contraseña no puede estar vacía")
	}
	hash, err := bcrypt.GenerateFromPassword(
		[]byte(password),
		bcrypt.DefaultCost,
	)
	if err != nil {
		return "", err
	}
	return string(hash), nil
}

// VerifyPassword comprueba una contraseña contra su hash.
func VerifyPassword(password, hash string) bool {
	return bcrypt.CompareHashAndPassword(
		[]byte(hash),
		[]byte(password),
	) == nil
}
