package aiagent

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"strings"
	"time"
)

// Each request uses the supported Haiku 5.5 ceiling. No artificial total output
// quota; continue after max_tokens until completion or cancellation/deadline.
func (h *Handler) longClaude(ctx context.Context, apiKey string, payload claudeRequest) (string, string, error) {
	client := *h.client
	client.Timeout = 0 // The request context sets the deadline, not the old 60s client timeout.
	var output strings.Builder
	original := append([]claudeMessage(nil), payload.Messages...)
	for {
		payload.MaxTokens = 128000
		wire := struct {
			claudeRequest
			Stream bool `json:"stream"`
		}{payload, true}
		body, err := json.Marshal(wire)
		if err != nil {
			return output.String(), "error", err
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.anthropic.com/v1/messages", bytes.NewReader(body))
		if err != nil {
			return output.String(), "error", err
		}
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("x-api-key", apiKey)
		req.Header.Set("anthropic-version", "2023-06-01")
		resp, err := client.Do(req)
		if err != nil {
			return output.String(), "transport_error", err
		}
		if resp.StatusCode < 200 || resp.StatusCode >= 300 {
			resp.Body.Close()
			return output.String(), "http_error", fmt.Errorf("Claude HTTP %d", resp.StatusCode)
		}
		before := output.Len()
		reason, err := readClaudeStream(resp, &output)
		resp.Body.Close()
		if err != nil {
			return output.String(), reason, err
		}
		if reason == "end_turn" || reason == "stop_sequence" {
			return output.String(), reason, nil
		}
		if reason != "max_tokens" {
			return output.String(), reason, fmt.Errorf("Claude terminó con %s", reason)
		}
		if output.Len() == before {
			return output.String(), reason, fmt.Errorf("Claude no produjo texto en la continuación")
		}
		if err := ctx.Err(); err != nil {
			return output.String(), reason, err
		}
		// Haiku 5.5 does not support assistant prefills. Continue using a user message.
		payload.Messages = append(append([]claudeMessage(nil), original...), claudeMessage{Role: "assistant", Content: output.String()}, claudeMessage{Role: "user", Content: "La respuesta anterior fue interrumpida por el límite técnico de salida. Continúa exactamente desde el último punto, sin repetir secciones ni inventar datos, hasta completar todas las secciones y la conclusión."})
	}
}

func readClaudeStream(resp *http.Response, out *strings.Builder) (string, error) {
	scan := bufio.NewScanner(resp.Body)
	scan.Buffer(make([]byte, 65536), 4*1024*1024)
	reason := "interrupted"
	finished := false
	for scan.Scan() {
		line := scan.Text()
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		data := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if data == "" {
			continue
		}
		var event struct {
			Type  string `json:"type"`
			Delta struct {
				Type       string `json:"type"`
				Text       string `json:"text"`
				StopReason string `json:"stop_reason"`
			} `json:"delta"`
		}
		if err := json.Unmarshal([]byte(data), &event); err != nil {
			return reason, err
		}
		switch event.Type {
		case "content_block_delta":
			if event.Delta.Type == "text_delta" {
				out.WriteString(event.Delta.Text)
			}
		case "message_delta":
			if event.Delta.StopReason != "" {
				reason = event.Delta.StopReason
			}
		case "message_stop":
			finished = true
		case "error":
			return "stream_error", fmt.Errorf("Error de Claude durante generación")
		}
	}
	if err := scan.Err(); err != nil {
		return reason, err
	}
	if !finished {
		return reason, fmt.Errorf("Conexión cerrada antes de message_stop")
	}
	return reason, nil
}

func reportDeadline(w http.ResponseWriter) {
	_ = http.NewResponseController(w).SetWriteDeadline(time.Now().Add(11 * time.Minute))
}
