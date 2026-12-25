# SRS: EDP 0 HH

Especificación de requisitos de software. Versión 0.1, 19 de diciembre de 2026. Estructura basada en ISO/IEC/IEEE 29148. Complementa el [PRD](PRD.md); los requisitos de comportamiento detallados, con escenarios, viven en los changes de OpenSpec (`openspec/changes/*/specs`).

> **Estado (19 dic 2026):** la demo implementa un subconjunto de este documento sobre Rito local, sin base de datos ni login. Ver [ADR 0004](adr/0004-demo-rito-local.md).

## 1. Introducción

### 1.1 Propósito
Definir qué debe hacer el sistema EDP 0 HH para que tres personas desarrollen en paralelo la web, la app Android y el backend con agentes, con criterios verificables.

### 1.2 Alcance
Plataforma web (oficina técnica, planificación, gerencia, mandante, administración), app Android del capataz y backend con agentes de IA que convierten evidencia de terreno en avance físico y estado de pago.

### 1.3 Definiciones
| Término | Significado |
|---|---|
| EDP | Estado de pago: cobro periódico de la constructora al mandante |
| BMP | Base de medición y pago: cómo se mide y paga cada partida del itemizado, con sub-etapas y % de pago |
| Partida | Ítem del itemizado del contrato, con unidad, cantidad y precio unitario |
| AWP, CWA, CWP, IWP | Advanced Work Packaging: área de construcción, paquete de construcción, paquete de trabajo de instalación |
| Sub-etapa | Fracción de una partida en la BMP (por ejemplo suministro, prearmado, montaje, entrega) con su % físico y % de pago |
| OT | Oficina técnica |
| ITO | Inspección técnica de obra, del mandante |
| HH | Horas hombre |
| Reporte de terreno | Mensaje del capataz con foto, audio o texto, asociado a su cuadrilla y turno |

### 1.4 Referencias
- `docs/PRD.md`
- `openspec/changes/` (requisitos con escenarios, diseño y tareas)
- Lienzo de diseño con las tres direcciones (enlace en el PRD, sección 6)
- Prototipo validado el 19 de diciembre (lógica de agentes, motor AWP, curva S, PDF del EDP), que se porta a este repositorio

## 2. Descripción general

### 2.1 Arquitectura

```
App Android (Expo)  ─┐                       ┌─> Claude API (agentes)
                     ├─> API (FastAPI) ──────┼─> Postgres (datos)
Web (React + Vite) ──┘        │              └─> Almacenamiento de archivos (fotos, audios, PDF)
                              │
        Auth: Supabase (Google y correo/clave) ─ JWT validado por la API
```

- **Backend**: Python 3.12, FastAPI, SQLAlchemy y Alembic. Contiene toda la lógica de negocio, el cálculo de montos y los agentes.
- **Base de datos y auth**: Supabase (Postgres, Auth con Google y correo/clave, Storage). Para desarrollo local, `supabase start` con Docker.
- **Web**: React 19 con Vite, TypeScript y Tailwind v4. Gantt con SVAR React Gantt (edición MIT). Decisión justificada en `docs/adr/0001-react-y-expo.md`.
- **Móvil**: Expo SDK 58 (React Native, TypeScript, expo-router) con NativeWind, solo Android en esta etapa, distribución por APK.
- **Código compartido**: monorepo con pnpm workspaces. `shared/` tiene tipos generados desde el OpenAPI de la API, cliente, esquemas Zod, roles y permisos, y formatos; `design/` tiene los tokens de diseño (`docs/adr/0002-direccion-a-tailwind.md`).
- **IA**: Claude Opus por defecto (modelo y esfuerzo configurables), con streaming de pasos hacia la interfaz.

### 2.2 Clases de usuario
Ver PRD sección 3. Roles del sistema: `admin`, `gerencia`, `oficina_tecnica`, `planificacion`, `capataz`, `mandante`, `lectura`.

### 2.3 Restricciones
- R1. Repositorio público: solo datos sintéticos; ningún secreto versionado (`.env` fuera de git).
- R2. El LLM interpreta; el código calcula. Ningún monto del EDP sale del modelo.
- R3. Sin doble factor en esta etapa.
- R4. Entrega de la demo el domingo 20 de diciembre de 2026 antes de las 14:00.

### 2.4 Supuestos
- Hay conexión a internet en el evento para Supabase y la API de Claude.
- El equipo tiene un proyecto de Google Cloud para el cliente OAuth y una API key de Anthropic.

## 3. Requisitos funcionales

Prioridad: **D** debe, **Db** debería, **P** podría. La columna Change indica dónde está el detalle en OpenSpec.

### 3.1 Acceso (change `add-auth-roles`)
| ID | Requisito | Prio. |
|---|---|---|
| RF-AUT-01 | El sistema permite iniciar sesión con una cuenta de Google en web y app Android | D |
| RF-AUT-02 | El sistema permite iniciar sesión con correo y clave (mínimo 8 caracteres) | D |
| RF-AUT-03 | El sistema no exige un segundo factor | D |
| RF-AUT-04 | Solo pueden entrar personas registradas por un administrador o invitadas a un proyecto; una cuenta de Google desconocida ve un mensaje claro y no accede | D |
| RF-AUT-05 | La sesión expira tras 12 horas sin uso en web y 30 días en la app | Db |
| RF-AUT-06 | Recuperación de clave por correo | P |
| RF-ROL-01 | Cada persona tiene uno o más perfiles; un perfil es un rol en un proyecto | D |
| RF-ROL-02 | Cada rol tiene permisos por módulo y acción (ver, crear, editar, aprobar, eliminar), configurables por el administrador | D |
| RF-ROL-03 | La API rechaza con 403 toda acción sin permiso, aunque la interfaz la oculte | D |
| RF-ROL-04 | El menú y las pantallas se ajustan al rol activo; quien tiene varios proyectos cambia de proyecto sin volver a entrar | D |
| RF-ROL-05 | El mandante solo ve los EDP y respaldos de sus propios contratos | D |
| RF-ROL-07 | El rol capataz no accede a EDP, montos, precios ni % de pago; la API omite esos campos y niega esos endpoints | D |
| RF-ROL-06 | Queda registro de quién cambió permisos y cuándo | Db |

### 3.2 Mantenedores y BMP (change `add-master-data`)
| ID | Requisito | Prio. |
|---|---|---|
| RF-MAN-01 | CRUD de empresas (constructora, mandante, subcontrato) con RUT validado | D |
| RF-MAN-02 | CRUD de proyectos con dirección, mandante, fechas y moneda | D |
| RF-MAN-03 | CRUD de contratos: tipo (precio unitario o suma alzada), % retención, % anticipo y amortización, reajuste (UF o ninguno), periodicidad y día de corte del EDP | D |
| RF-MAN-04 | CRUD del itemizado: código, descripción, unidad, cantidad de contrato, precio unitario; total calculado | D |
| RF-MAN-05 | CRUD de cuadrillas: especialidad, turno, capataz por turno, dotación | D |
| RF-MAN-06 | CRUD de personas: nombre, correo, teléfono, cuadrilla y perfiles | D |
| RF-MAN-07 | CRUD de turnos (por defecto día 08:00 a 20:00 y noche 20:00 a 08:00) | D |
| RF-MAN-08 | CRUD de estructura AWP (CWA, CWP, IWP) enlazada a partidas y tareas del programa | Db |
| RF-MAN-09 | Catálogo de causas de no avance (clima, materiales, planos, permisos, equipos, otra) | Db |
| RF-MAN-10 | Calendario de días no laborables por proyecto | Db |
| RF-MAN-11 | Importar itemizado y BMP desde Excel con vista previa y errores por fila | P |
| RF-BMP-01 | Cada partida tiene una BMP con criterio de medición en texto, unidad y una o más sub-etapas | D |
| RF-BMP-02 | Cada sub-etapa tiene % físico y % de pago; los % de pago de una partida suman 100% o el sistema no deja guardar | D |
| RF-BMP-03 | Cada sub-etapa declara la evidencia exigida (foto, video, documento) y los documentos que condicionan el pago (por ejemplo protocolo de torque) | D |
| RF-BMP-04 | Se puede partir de una BMP estándar por tipo de partida y ajustarla por contrato | Db |
| RF-BMP-05 | Los cambios a la BMP no alteran EDP ya enviados; quedan versionados con fecha | Db |

### 3.3 Programa y Gantt (change `add-schedule-gantt`)
| ID | Requisito | Prio. |
|---|---|---|
| RF-PRG-01 | Ver el programa como Gantt con tabla (ID, tarea, responsable, inicio, fin, predecesoras, %) y barras en el tiempo | D |
| RF-PRG-02 | Crear, editar y eliminar tareas, hitos y tareas resumen (jerarquía CWA > CWP > IWP > step) | D |
| RF-PRG-03 | Mover una tarea arrastrando la barra y cambiar su duración arrastrando el borde | D |
| RF-PRG-04 | Predecesoras con tipo FC, CC, FF y CF y desfase en días; el sistema impide ciclos | D |
| RF-PRG-05 | Responsable (persona) y cuadrilla por tarea | D |
| RF-PRG-06 | Filtros por área, cuadrilla, responsable, estado y ruta crítica, combinables; escala día, semana y mes | D |
| RF-PRG-07 | Ruta crítica calculada por el backend (CPM) y resaltada | D |
| RF-PRG-08 | Al editar, el sistema muestra antes de guardar qué sucesoras e hitos se mueven | Db |
| RF-PRG-09 | Importar y exportar .xer de Primavera P6 con vista previa de cambios | Db |
| RF-PRG-10 | El avance de las tareas se actualiza con los reportes validados de terreno | D |
| RF-PRG-11 | Cambios al programa pedidos en lenguaje natural, con propuesta y confirmación | P |
| RF-PRG-12 | Historial de cambios por tarea (quién, qué, cuándo) | Db |

### 3.4 App Android del capataz (change `add-foreman-mobile-app`)
| ID | Requisito | Prio. |
|---|---|---|
| RF-MOV-01 | Ingreso con Google o correo y clave; la app recuerda la sesión | D |
| RF-MOV-02 | Pantalla de hoy con las tareas del turno de su cuadrilla, avance y la evidencia o documentos que faltan para cerrarlas | D |
| RF-MOV-03 | Reportar con foto (cámara o galería), audio o texto, en una conversación con el agente | D |
| RF-MOV-04 | El agente responde con lo que registró (tarea, cantidad, % físico), sin montos | D |
| RF-MOV-11 | El capataz nunca ve el estado de pago, montos, precios ni % de pago de la BMP; solo controla e informa avances | D |
| RF-MOV-05 | "No pude avanzar": registra la causa y propone de 2 a 3 tareas alternativas listas para el turno | D |
| RF-MOV-06 | Respuestas rápidas sugeridas por el agente | D |
| RF-MOV-12 | El agente se presenta en la app como **Rito**, con su avatar (`design/avatar/`) en el encabezado y en cada respuesta | D |
| RF-MOV-07 | Avisos proactivos: clima, documentos pendientes, tareas reprogramadas | Db |
| RF-MOV-08 | Sin señal, los reportes quedan en cola y se envían al volver la conexión | Db |
| RF-MOV-09 | Entrega de turno automática con resumen para el capataz siguiente | Db |
| RF-MOV-10 | Notificaciones push | P |

### 3.5 Agente de terreno y EDP (change `add-edp-review`)
| ID | Requisito | Prio. |
|---|---|---|
| RF-AGT-01 | El agente identifica cuadrilla, turno y tarea probable de cada reporte por el usuario, la hora y el texto | D |
| RF-AGT-02 | El agente interpreta fotos, audios (transcripción) y texto y propone avance por IWP y sub-etapa con nivel de confianza | D |
| RF-AGT-03 | Bajo el umbral de confianza configurable (por defecto 85%), el avance va a revisión de OT | D |
| RF-AGT-04 | El agente pide al capataz la evidencia o el documento que falta según la BMP | D |
| RF-AGT-05 | La interfaz muestra en streaming los pasos que ejecuta el agente | D |
| RF-EDP-01 | Al corte, el sistema arma el EDP: cantidades validadas por partida, precio por cantidad según BMP, retención, amortización de anticipo y reajuste | D |
| RF-EDP-02 | Bandeja de revisión de OT con las partidas que requieren criterio humano, su evidencia y la explicación del agente | D |
| RF-EDP-03 | Acciones de OT por partida: validar, validar parcial, pedir respaldo, observar | D |
| RF-EDP-04 | PDF del EDP con resumen, detalle por partida y anexo fotográfico | D |
| RF-EDP-05 | Enviar el EDP al mandante; queda inmutable salvo nueva revisión | D |
| RF-EDP-06 | Portal del mandante: aprobar, observar con comentario, pedir respaldo o rechazar por partida, y aprobar el EDP completo | D |
| RF-EDP-07 | Cada monto del EDP es trazable a sus reportes, evidencias y regla de la BMP | D |
| RF-EDP-08 | El agente recuerda observaciones y rechazos previos del mandante y los anticipa | Db |
| RF-EDP-09 | Registro de HH de confección (meta 0) y tiempos de revisión | Db |

### 3.6 Diseño web (change `add-web-design-system`)
| ID | Requisito | Prio. |
|---|---|---|
| RF-UI-01 | Web y app usan la dirección A (Plano técnico) con tokens de color, tipografía, tamaños y radios en `design/tokens.json`, aplicados con Tailwind (web) y NativeWind (app); cambiar un token no exige tocar componentes | D |
| RF-UI-02 | Navegación por rol con cambio de proyecto | D |
| RF-UI-03 | Asistente IA accesible desde toda la web | Db |

### 3.7 Seguridad en terreno

| ID | Requisito | Verif. |
|---|---|---|
| RF-SEG-01 | El capataz avisa un peligro, un casi accidente o una persona lesionada con un botón siempre visible, por voz, texto o foto, también con los lentes | D |
| RF-SEG-02 | Si hay una persona lesionada, lo primero en pantalla es pedir ayuda. El aviso con botón se registra por regla, sin esperar a la IA | P |
| RF-SEG-03 | El capataz puede detener una tarea. Mientras está detenida no se ofrece como alternativa y su avance no se valida solo | P |
| RF-SEG-04 | Una tarea detenida se retoma solo cuando oficina técnica dice qué se hizo y el capataz lo confirma en terreno | P |
| RF-SEG-05 | Oficina técnica ve cada aviso con gravedad, fotos, responsable e historial | D |
| RF-SEG-06 | Sin señal, el aviso sale primero que el resto de la cola y la app dice que avise por radio | P |
| RF-SEG-07 | El capataz ve si su aviso no ha salido, se envió o ya lo vio oficina técnica. Rito nunca dice que llegó sin saberlo | P |

### 3.8 Proyección de la obra

| ID | Requisito | Verif. |
|---|---|---|
| RF-PRO-01 | Proyecta el término de cada partida y de la obra con el rendimiento real de cada cuadrilla, con rango probable | P |
| RF-PRO-02 | Oficina técnica prueba más personas, horas extra o adelantar lo que se cobra antes, y ve el efecto en plazo, costo y estados de pago | P |
| RF-PRO-03 | El sistema busca el plan de menor costo esperado. Todo lo calcula el código, nunca la IA, y los supuestos están a la vista | P |
| RF-PRO-04 | Al guardar un plan, los capataces reciben por dónde partir, sin montos | P |
| RF-PRO-05 | A una cuadrilla con un peligro grave abierto no se le proponen horas extra | P |

### 3.9 Fotos contra el BIM

| ID | Requisito | Verif. |
|---|---|---|
| RF-BIM-01 | Un agente compara las fotos de cada paquete con los elementos del modelo y cuenta los montados, con su confianza | D |
| RF-BIM-02 | Lo dudoso, o lo reportado que no se ve en la foto, lo confirma oficina técnica antes de marcarse | P |
| RF-BIM-03 | Se ve la foto junto al modelo o encima, y el modelo distingue montado, por montar y sin confirmar | D |
| RF-BIM-04 | Lo que ve el agente no cambia el avance validado ni el EDP | P |

## 4. Requisitos no funcionales

| ID | Requisito |
|---|---|
| RNF-01 Rendimiento | La API responde lecturas comunes en menos de 500 ms (p95) con datos de demo. El agente entrega su primer paso visible en menos de 3 s |
| RNF-02 Disponibilidad | La demo funciona sin key de IA en modo simulado (reglas fijas) |
| RNF-03 Seguridad | HTTPS; JWT validado en cada request; permisos verificados en el backend; secretos solo en variables de entorno; fotos en almacenamiento privado con URL firmada |
| RNF-04 Privacidad | Solo datos sintéticos en el repo y la demo; fotos sin rostros identificables |
| RNF-05 Usabilidad móvil | Objetivos táctiles de 48 dp o más; contraste 4,5:1; un reporte en menos de 30 s |
| RNF-06 Accesibilidad web | WCAG 2.2 AA en contraste, foco visible y navegación con teclado |
| RNF-07 Trazabilidad | Auditoría de cambios en permisos, BMP, programa y decisiones del EDP |
| RNF-08 Mantenibilidad | Pruebas automatizadas del cálculo del EDP y de permisos; lint en CI |
| RNF-09 Idioma | Interfaz en español de Chile; montos en CLP y UF con formato chileno |
| RNF-10 Portabilidad | Android 10 o superior |

## 5. Modelo de datos (entidades principales)

```
Empresa(id, rut, razon_social, tipo)
Proyecto(id, nombre, direccion, mandante_id, inicio, termino)
Contrato(id, proyecto_id, tipo[PU|SA], moneda, retencion_pct, anticipo_pct, reajuste[UF|NINGUNO], dia_corte)
Partida(id, contrato_id, codigo, descripcion, unidad, cantidad, precio_unitario)
BMP(id, partida_id, criterio, version, vigente_desde)
SubEtapa(id, bmp_id, nombre, pct_fisico, pct_pago, evidencia[], documentos[])
AWP: CWA(id, proyecto_id) > CWP(id, cwa_id) > IWP(id, cwp_id, partida_id)
Tarea(id, proyecto_id, iwp_id?, padre_id?, nombre, tipo[tarea|hito|resumen], inicio, fin, avance_pct, responsable_id, cuadrilla_id)
Dependencia(id, predecesora_id, sucesora_id, tipo[FC|CC|FF|CF], desfase_dias)
Persona(id, nombre, correo, telefono, auth_uid)
Rol(id, nombre) ; Permiso(rol_id, modulo, accion) ; Perfil(persona_id, proyecto_id, rol_id)
Cuadrilla(id, proyecto_id, nombre, especialidad) ; Turno(id, nombre, inicio, fin) ; CuadrillaTurno(cuadrilla_id, turno_id, capataz_id, dotacion)
Reporte(id, persona_id, cuadrilla_id, turno_id, fecha, texto, transcripcion, estado)
Evidencia(id, reporte_id, tipo[foto|audio|video|documento], url, metadatos)
AvancePropuesto(id, reporte_id, iwp_id, sub_etapa_id, cantidad, confianza, estado[propuesto|validado|observado])
CausaNoAvance(id, reporte_id, causa, detalle)
EDP(id, contrato_id, numero, periodo, estado[borrador|revision|enviado|aprobado|observado], bruto, retencion, anticipo, reajuste, neto)
EDPLinea(id, edp_id, partida_id, cantidad, monto, estado, comentario_ot, decision_mandante)
Auditoria(id, persona_id, entidad, entidad_id, accion, antes, despues, fecha)
```

## 6. Interfaces externas

### 6.1 API (resumen; contrato OpenAPI generado por FastAPI en `/docs`)
| Método y ruta | Uso |
|---|---|
| `GET /me` | Persona, perfiles y permisos del usuario autenticado |
| `GET/POST/PATCH/DELETE /proyectos`, `/contratos`, `/partidas`, `/cuadrillas`, `/personas`, `/turnos` | Mantenedores |
| `GET/PUT /partidas/{id}/bmp` | BMP de una partida |
| `GET/POST/PATCH/DELETE /proyectos/{id}/tareas`, `/dependencias` | Programa |
| `GET /proyectos/{id}/ruta-critica` | CPM |
| `POST /proyectos/{id}/xer/importar`, `GET /proyectos/{id}/xer` | P6 |
| `POST /reportes` (multipart) | Reporte de terreno desde la app |
| `GET /reportes/{id}/eventos` (SSE) | Pasos del agente en streaming |
| `POST /contratos/{id}/edp` | Armar EDP del período |
| `GET /edp/{id}`, `POST /edp/{id}/lineas/{linea}/decision` | Revisión OT y decisión del mandante |
| `GET /edp/{id}/pdf` | PDF |
| `GET/PUT /roles/{id}/permisos` | Administración de permisos |

### 6.2 Integraciones
- Supabase Auth (Google OAuth 2.0 y correo/clave).
- Claude API (Anthropic) con streaming.
- Pronóstico del tiempo (API pública) para avisos de clima.

## 7. Matriz inicial de roles y permisos

V ver, C crear, E editar, A aprobar, X eliminar. El capataz no tiene ningún acceso a EDP, montos ni precios (RF-ROL-07).

| Módulo | admin | gerencia | oficina_tecnica | planificacion | capataz | mandante | lectura |
|---|---|---|---|---|---|---|---|
| Usuarios y roles | VCEX | V | | | | | |
| Mantenedores | VCEX | V | VCE | V | | | V |
| BMP | VCEX | V | VCEA | V | | V | V |
| Programa y Gantt | VCEX | V | V | VCEX | V (sus tareas) | | V |
| Reportes de terreno | V | V | VA | V | VC (propios, sin montos) | | V |
| Revisión del EDP | V | V | VEA | | | | V |
| EDP enviado | V | VA | VE | | | VA (sus contratos) | V |
| Indicadores (en Gerencia) y chat | V | V | V | V | | | V |

## 8. Trazabilidad

| Change de OpenSpec | Requisitos | Frente sugerido |
|---|---|---|
| `add-auth-roles` | RF-AUT, RF-ROL, base del proyecto | Persona 1: backend y plataforma |
| `add-master-data` | RF-MAN, RF-BMP | Persona 1 (API) y Persona 2 (pantallas) |
| `add-web-design-system` | RF-UI | Persona 2: web |
| `add-schedule-gantt` | RF-PRG | Persona 2: web |
| `add-foreman-mobile-app` | RF-MOV | Persona 3: móvil y agentes |
| `add-edp-review` | RF-AGT, RF-EDP | Persona 3 (agente) y Persona 2 (bandeja y portal) |

Los GitHub issues (ver `docs/issues.md`) referencian estos IDs.
