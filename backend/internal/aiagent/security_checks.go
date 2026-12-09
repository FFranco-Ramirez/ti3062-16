package aiagent

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"
)

type cloudCheck struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Status    string `json:"status"`
	Evidence  string `json:"evidence"`
	Framework string `json:"framework"`
}
type cloudEvidence struct {
	Host       string       `json:"host"`
	ObservedAt time.Time    `json:"observed_at"`
	Fresh      bool         `json:"fresh"`
	Checks     []cloudCheck `json:"checks"`
	Error      string       `json:"error,omitempty"`
}

func readCloudEvidence() []cloudEvidence {
	dir := os.Getenv("CLOUDOPS_AUDIT_DIR")
	if dir == "" {
		dir = "/var/lib/cloudops-audit"
		if os.PathSeparator == '\\' {
			if cache, err := os.UserCacheDir(); err == nil {
				dir = filepath.Join(cache, "CloudOps16", "audit")
			}
		}
	}
	result := make([]cloudEvidence, 0, 2)
	for _, host := range []string{"web-16", "bd-16"} {
		item := cloudEvidence{Host: host, Checks: []cloudCheck{}}
		path := filepath.Join(dir, host+".json")
		if st, err := os.Stat(path); err != nil || st.Size() > 256*1024 {
			item.Error = "Evidencia no disponible"
			result = append(result, item)
			continue
		}
		data, err := os.ReadFile(path)
		if err != nil || json.Unmarshal(data, &item) != nil || item.Host != host || len(item.Checks) == 0 {
			result = append(result, cloudEvidence{Host: host, Checks: []cloudCheck{}, Error: "Evidencia inválida"})
			continue
		}
		age := time.Since(item.ObservedAt)
		item.Fresh = age >= -time.Minute && age <= 15*time.Minute
		if !item.Fresh {
			item.Error = "Evidencia desactualizada"
			for i := range item.Checks {
				item.Checks[i].Status = "STALE"
			}
		}
		result = append(result, item)
	}
	return result
}
func (h *Handler) securityChecks(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]any{"hosts": readCloudEvidence()})
}
func securityAppendix(e []cloudEvidence) string {
	var b strings.Builder
	b.WriteString("\n\n## Anexo: pruebas técnicas originales (sin interpretación IA)\n")
	for _, host := range e {
		fmt.Fprintf(&b, "\n### %s | %s\n", host.Host, host.ObservedAt.UTC().Format(time.RFC3339))
		if host.Error != "" {
			fmt.Fprintf(&b, "Estado de evidencia: %s\n", host.Error)
		}
		for _, c := range host.Checks {
			fmt.Fprintf(&b, "\n- [%s] %s — %s\n  Evidencia: %s\n  Referencia orientativa: %s\n", c.Status, c.ID, c.Name, c.Evidence, c.Framework)
		}
	}
	b.WriteString("\nReferencias: NIST CSF 2.0 (https://www.nist.gov/cyberframework); NIST SP 800-53 Rev. 5 (https://csrc.nist.gov/pubs/sp/800/53/r5/final); ISO/IEC 27001:2022 (https://www.iso.org/standard/27001); ISO/IEC 27002:2022 (https://www.iso.org/standard/75652.html). Estas referencias orientan el análisis; no acreditan certificación ni cumplimiento integral.\n")
	return b.String()
}
