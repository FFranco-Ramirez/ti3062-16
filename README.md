# CloudOps Manager · TI3062-16

Proyecto integrador de Seguridad en Infraestructura Cloud y Redes, Evaluación 4, INACAP La Serena.

**Autor:** Franco Ramírez ([@FFranco-Ramirez](https://github.com/FFranco-Ramirez)) · Número de lista: **16**.

CloudOps reúne dos aplicaciones web: un gestor académico de planificación y evidencias, y una aplicación de gestión de incidentes, monitoreo de infraestructura y auditoría técnica con generación de informes asistida por inteligencia artificial.

## Accesos

| Servicio | Dirección | Estado |
|---|---|---|
| Portal y gestor del proyecto | https://ti3062-16-1bk.pages.dev/ | Publicación final pendiente |
| Aplicación de incidentes y monitoreo | https://100.63.81.138/?view=monitoring | Desplegada en AWS; requiere autenticación |
| Código fuente | https://github.com/FFranco-Ramirez/ti3062-16 | Repositorio del proyecto |
| Datos del gestor | `data/proyecto-16.json` | Exportar desde el gestor e incorporar antes de la entrega |

La dirección pública corresponde a la IP elástica informada para WEB-16. El certificado HTTPS de la versión de prueba es autofirmado; la confianza pública del certificado no está acreditada. No se deben proporcionar credenciales si no se ha verificado la identidad del servidor.

## Arquitectura general

```mermaid
flowchart LR
    U[Usuario / administrador]
    GH[GitHub: ti3062-16]
    CF[Cloudflare Pages<br/>Portal y gestor de hitos]
    JSON[JSON del proyecto<br/>data/proyecto-16.json]
    TECH[PDF técnico del gestor]
    U --> CF
    GH -. publicación pendiente .-> CF
    JSON <-->|Importar / exportar| CF
    CF --> TECH
    subgraph AWS[Amazon Web Services]
        IGW[Internet Gateway IGW-16]
        subgraph VPC[VPC-16 · 10.16.0.0/16]
            subgraph PUB[Subred pública · 10.16.1.0/24]
                W[WEB-16<br/>10.16.1.39<br/>IP elástica 100.63.81.138]
                N[Nginx 80/443]
                R[React · incidentes y monitoreo]
                G[Go API · 127.0.0.1:8080]
                W --- N
                N --> R
                N --> G
            end
            subgraph PRIV[Subred privada · 10.16.2.0/24]
                B[BD-16<br/>10.16.2.44<br/>Sin IP pública]
                P[PostgreSQL · ti3062_16]
                BK[EBS 5 GiB + LUKS<br/>/respaldos]
                B --- P
                P -->|pg_dump diario| BK
            end
            W -->|SSH interno 22| B
            G -->|5432/TLS| P
        end
        IGW --> W
    end
    U -->|HTTPS 443 / SSH autorizado 22| IGW
    CF -. enlace al sistema AWS .-> U
    G <-->|HTTPS 443 · análisis| AI[Anthropic Claude Haiku 5.5]
```

El portal proporciona navegación hacia los dos sistemas. Cloudflare Pages no actúa como proxy de PostgreSQL ni ejecuta el backend Go. El navegador accede directamente a la aplicación AWS al seleccionar el enlace correspondiente.

## Direccionamiento y red

| Componente | Configuración |
|---|---|
| VPC | `VPC-16`, `10.16.0.0/16` |
| Subred pública | `10.16.1.0/24`, ruta de Internet hacia IGW |
| Subred privada | `10.16.2.0/24`, sin salida directa a Internet en el diseño final |
| WEB-16 | `10.16.1.39`; IP elástica informada `100.63.81.138` |
| BD-16 | `10.16.2.44`; sin IP pública |
| API Go | `127.0.0.1:8080`, detrás de Nginx |
| PostgreSQL | TCP `5432`, conexión interna con TLS y usuario `cloudops_app` |

### Reglas mínimas de Security Groups requeridas por la pauta

| Grupo | Puerto | Origen esperado |
|---|---|---|
| `sg-web-16` | TCP 80/443 | Internet |
| `sg-web-16` | TCP 22 | IP administrativa autorizada |
| `sg-bd-16` | TCP 5432 | `sg-web-16` |
| `sg-bd-16` | TCP 22 | Instancia WEB-16 |

Estas son las reglas objetivo de la evaluación, no una exportación de la consola. Deben contrastarse con las reglas efectivas, tablas de rutas y zonas de disponibilidad. La auditoría observó además TCP 9100 en UFW de BD-16 desde WEB-16 para monitoreo; se debe justificar o retirar según el alcance estricto de la pauta.

## Auditoría automatizada y agente IA

```mermaid
flowchart TD
    subgraph BD[BD-16]
        CB[Recolector Python<br/>systemd cada 5 minutos]
        EB[JSON de evidencia BD]
        CB --> EB
    end
    subgraph WEB[WEB-16]
        CW[Recolector Python<br/>systemd cada 5 minutos]
        EW[JSON de evidencia WEB]
        STORE[Archivos de evidencia<br/>/var/lib/cloudops-audit]
        API[API Go · autenticación y roles]
        AG[Agente de informes]
        CW --> EW --> STORE
        STORE --> API --> AG
    end
    EB -->|SSH restringido de solo lectura<br/>iniciado desde WEB-16| STORE
    DB[(PostgreSQL: incidentes)] --> AG
    AG -->|Contexto y resúmenes de pruebas| AI[Claude Haiku 5.5]
    AI -->|Análisis normativo y hallazgos| AG
    STORE -->|Comandos, salida y código de retorno| APP[Anexo determinista]
    AG --> PDF[Informe de auditoría PDF<br/>React + jsPDF-AutoTable]
    APP --> PDF
    API --> UI[Panel de estado y controles]
```

El modelo interpreta evidencia y registros; no recibe permiso para ejecutar comandos arbitrarios ni administra directamente AWS. Los recolectores realizan comprobaciones predefinidas, guardan resultados con fecha, estado, comando, STDOUT, STDERR y código de retorno. Las salidas filtradas se anexan al informe sin depender de la interpretación del modelo. La evidencia antigua se distingue de las mediciones recientes y las pruebas manuales no se presentan como aprobadas sin respaldo.

El informe V3 incorpora topología, tablas reales, análisis NIST CSF 2.0, NIST SP 800-53 Rev. 5, ISO/IEC 27001 y 27002, CIA, COBIT e ITIL, riesgos residuales y mejoras. Estas referencias son orientativas y no constituyen certificación.

## Identidades y controles

| Rol | Usuario Linux | Grupo |
|---|---|---|
| Administración | `admin16` | `administracion16` |
| Desarrollo | `dev16` | `desarrollo16` |
| Auditoría | `audit16` | `auditoria16` |

Los tres usuarios y grupos existen en ambos servidores. Se configuraron llaves ED25519, MFA TOTP administrativo, directorios restringidos, sudoers por rol, firewall UFW y auditd. Las identidades de la aplicación son independientes de las cuentas Linux.

Se implementó un volumen LUKS para los respaldos de BD-16, cron diario, una restauración temporal exitosa y snapshots EBS. La evidencia histórica de restauración y snapshots debe incorporarse al gestor. El acceso provisional `ubuntu`, la evaluación de LUKS en WEB-16 y la validación exacta de SG/rutas permanecen como asuntos de cierre; no se declara cumplimiento total.

## Estructura del repositorio

```text
ti3062-16/
├── management/                  # Gestor académico React / Vite y portal
│   └── public/inicio.html       # Landing page
├── application/frontend/        # Interfaz de incidentes, monitoreo e informes
├── backend/                     # API Go y conexión PostgreSQL
│   ├── cmd/api/
│   └── internal/aiagent/        # Auditoría y generación IA
├── infra/security/              # Recolectores e instalación Linux
├── data/proyecto-16.json         # Archivo de entrega (exportación pendiente)
└── README.md
```

## Uso local y demostración

Requisitos de desarrollo: Git, Node.js/npm, Go y Docker con PostgreSQL, según la configuración local del repositorio. Las variables de entorno y las credenciales deben configurarse de forma privada, nunca incluirse en Git.

Clonar el repositorio:

```bash
git clone https://github.com/FFranco-Ramirez/ti3062-16.git
cd ti3062-16
```

Gestor del proyecto:

```bash
cd management
npm ci
npm run dev
```

Usar la URL indicada por Vite. Para validar la compilación destinada a Cloudflare:

```bash
npm run build
npm run preview
```

Aplicación web de incidentes y monitoreo (en otra terminal, desde la raíz):

```bash
cd application/frontend
npm ci
npm run dev
```

El backend requiere PostgreSQL y sus variables privadas de conexión. Con la base de datos inicializada, desde la raíz del repositorio:

```bash
cd backend
go build ./...
go run ./cmd/api
```

La configuración de producción se mantiene en el servidor. La clave `ANTHROPIC_API_KEY` se configura exclusivamente en el entorno del backend; no debe llegar al navegador, al JSON exportado ni al repositorio.

## Restauración del proyecto académico

1. Abrir el gestor del proyecto en el navegador.
2. Importar `data/proyecto-16.json` usando la opción de importación.
3. Comprobar los hitos, tareas, requerimientos, controles, evidencias y validaciones.
4. Modificar un dato y regenerar el PDF técnico para comprobar que el documento refleja la información actual.
5. Exportar nuevamente el JSON para guardar los avances.

El JSON académico no es un dump de PostgreSQL. Es la exportación de los datos del sistema de gestión, que permite trasladar y recuperar el proyecto entre navegadores y equipos.

## Validaciones de la evaluación

| ID | Prueba | Resultado esperado |
|---|---|---|
| P1 | Acceso externo e inserción/listado de incidentes | Aplicación operativa |
| P2 | Escaneo exterior de BD-16 | Sin acceso público |
| P3 | Conexión PostgreSQL con usuario de aplicación | Acceso exitoso solo desde WEB-16 |
| P4 | Intento de salida a Internet desde BD-16 | Falla de conexión esperada |

El informe de auditoría es un complemento del documento técnico generado desde el gestor de proyecto. Las evidencias y hallazgos se deben vincular a las tareas, requerimientos y controles NIST correspondientes.

## Referencias

- [NIST Cybersecurity Framework 2.0](https://www.nist.gov/cyberframework)
- [NIST SP 800-53 Rev. 5](https://csrc.nist.gov/pubs/sp/800/53/r5/final)
- [ISO/IEC 27001](https://www.iso.org/standard/27001)
- [ISO/IEC 27002:2022](https://www.iso.org/standard/75652.html)
- [AWS Well-Architected Framework](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html)

Proyecto académico individual · TI3062 · INACAP · 2026.## Diagrama general de arquitectura
![Topologia CloudOps TI3062-16](docs/topologia-cloudops.svg)## Importación de proyectos personalizados
CloudOps Manager permite crear, exportar e importar proyectos
en formato JSON mediante su interfaz web.
### Estructura compatible
```json
{
  "format": "cloudops-manager",
  "schemaVersion": 3,
  "exportedAt": "2026-12-09T16:00:00-03:00",
  "tables": {
    "projects": [
      {
        "id": 1,
        "name": "Mi proyecto",
        "description": "Descripción del proyecto",
        "createdAt": "2026-12-09T16:00:00-03:00"
      }
    ],
    "milestones": [
      {
        "id": 1,
        "projectId": 1,
        "title": "Diseño inicial",
        "description": "Planificación del proyecto",
        "dueDate": "2026-12-10",
        "createdAt": "2026-12-09T16:00:00-03:00"
      }
    ],
    "tasks": [
      {
        "id": 1,
        "projectId": 1,
        "milestoneId": 1,
        "title": "Definir requerimientos",
        "description": "Identificar necesidades",
        "status": "pending",
        "responsible": "Responsable del proyecto",
        "role": "Desarrollo",
        "startDate": "2026-12-09",
        "endDate": "2026-12-10",
        "createdAt": "2026-12-09T16:00:00-03:00",
        "dependencyIds": []
      }
    ],
    "projectAnalyses": [],
    "analysisItems": [],
    "requirements": []
  }
}
```
### Estados de las tareas
- pending: Pendiente.
- in_progress: En progreso.
- completed: Completada.
### Roles disponibles
- Administración.
- Desarrollo.
- Auditoría.
### Reglas de importación
- Mantener la versión de esquema compatible.
- Utilizar identificadores únicos dentro de cada tabla.
- Asociar las tareas y los hitos a proyectos existentes.
- Utilizar fechas en formato ISO.
- Mantener referencias válidas entre tareas y dependencias.
- Incluir las seis tablas, aunque algunas estén vacías.
- No incorporar contraseñas, tokens ni credenciales.
La importación reemplaza los datos locales previa confirmación
y genera una copia de respaldo.
Los datos se almacenan en IndexedDB mediante Dexie.
El Dashboard y el Kanban se actualizan desde esos registros.
Para construir archivos con análisis y requerimientos completos,
se recomienda exportar un proyecto existente y utilizarlo como
plantilla.
### Proyecto de demostración
El archivo `data/proyecto-16.json` contiene la planificación
del proyecto integrador TI3062-16.

### Esquema v4

El formato JSON actual utiliza schemaVersion: 4 y añade `academicRecords` (sección, código, título, descripción, resultado esperado/observado, estado, NIST, RF/RNF, tareas y evidencias). Los respaldos v3 también se pueden importar; luego exportar v4. No publicar secretos ni capturas con credenciales. La plantilla completa es `data/proyecto-16.json`.
