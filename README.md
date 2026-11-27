# IronCore GymOS — Plataforma Multi-Gimnasio White-Label con Licenciamiento

Sistema integral de gestión para gimnasios diseñado para ser **comercializado como software propio (SaaS Multi-Gimnasio o instalación local en gimnasios de barrio)**, personalizable **100% sin tocar código** y protegido con **claves de licencia criptográficas firmadas (HMAC-SHA256)**.

---

## Características Principales

### 1. Comercialización Multi-Gimnasio y Licencias (Para el Dueño del Software)
- **Consola Super Admin (`/platform`)**: crea gimnasios clientes en 30 segundos, monitorea MRR, socios totales en tu red y licencias por vencer.
- **Generador de Licencias Firmadas (`ICG-PRO-ANU-...`)**: modalidades `TRIAL_14D`, `MENSUAL`, `ANUAL` y `VITALICIA`, en niveles `BARRIO`, `PRO` y `ENTERPRISE` con control de límite de socios, staff y módulos habilitados.
- **Activación Local / Remota sin Código**: el dueño de cualquier gimnasio puede pegar su clave de licencia en **Marca & Licencia** para renovar o subir de plan al instante.
- **Modo Soporte / Impersonación**: entra a administrar o configurar cualquier gimnasio cliente en 1 clic desde tu consola.

### 2. Estudio White-Label (Personalización Sin Código por Gimnasio)
- Sube **logo propio** (se refleja en menú, kiosco, carnet QR, mini-web y ticket térmico).
- Selector de **colores de marca en vivo** (presets profesionales + selector libre) y modo **Oscuro / Claro**.
- Configuración de **moneda** (`COP $`, `MXN $`, `USD $`, `PEN S/`, `ARS $`, `EUR €`), impuesto, **métodos de pago editables** (`Efectivo`, `Nequi`, `Daviplata`, `Transferencia`, `Tarjeta`, `Yape/Plin`), encabezados/pies de ticket térmico y plantillas de WhatsApp.
- **Mini-Web Pública auto-generada (`/portal/:slug`)** y **Carnet Digital QR (`/carnet/:qrToken`)** para el celular del socio.

### 3. Operación Completa del Gimnasio
- **Dashboard Gerencial**: Estado General del Gym (`/100`), Resumen del Día, Evolución de Ingresos vs Gastos, Origen de Ingresos (Donut), Alumnos que requieren atención (vencidos, por vencer, deuda, inactivos) y Próximos Cumpleaños con saludo directo por WhatsApp.
- **Control de Acceso / Kiosco (`/kiosk`)**: validación por código, cédula, RFID o QR; foto grande del socio; alertas de adeudo/vencimiento; **bloqueo automático por restricción horaria del plan** (ej. Plan Estudiantil Mañanas); rutina activa del día; feedback sonoro; **Visita Diaria / Pase Libre** en 1 clic.
- **Socios 360° (`/members`)**: ficha completa, foto, pagos parciales (abonos), congelamiento de membresía, efectividad de asistencias (%), riesgo de abandono (Churn) y Carnet QR.
- **Planes flexibles (`/plans`)**: por días, semanas, meses o tiqueteras por sesiones, con restricciones de días y franjas horarias.
- **Punto de Venta POS (`/pos`) e Inventario (`/inventory`)**: código de barras, venta cruzada (productos + plan en 1 ticket), descuentos, **pagos combinados/mixtos**, venta a crédito, compras a proveedores, alertas de stock bajo e **impresión de ticket térmico 58/80mm**.
- **Caja y Cortes por Turno (`/cash`)**: apertura con base, movimientos dinámicos con conceptos del sistema y personalizados, separación estricta de efectivo vs transferencias y **Arqueo / Corte de Caja** con cálculo de sobrante/faltante.
- **Entrenamiento, Clases Grupales y Evaluación Física**: biblioteca pre-cargada + ejercicios propios, constructor de rutinas, calendario de clases con control de cupos, evaluación corporal (IMC, TMB/BMR, ICC/WHR y gráficas de progreso).
- **Marketing WhatsApp, NPS y Roles Anti-Robo (RBAC)**: audiencias segmentadas, encuestas Net Promoter Score y permisos granulares (incluyendo bloqueo de borrado y anulación de pagos para empleados) + auditoría y respaldo JSON en 1 clic.

---

## Inicio Rápido

```bash
# 1. Instalar dependencias (raíz, servidor y cliente)
npm run install:all

# 2. Iniciar Backend API (puerto 4000) + Frontend React (puerto 5173)
npm run dev

# 3. Ejecutar pruebas automatizadas del backend
npm test

# 4. Compilar para producción (el servidor sirve automáticamente el frontend compilado)
npm run build
npm start
```

## Credenciales de Demostración Pre-cargadas

| Rol | Usuario | Contraseña | Descripción |
|---|---|---|---|
| **Dueño Plataforma (Super Admin)** | `superadmin` | `Admin123*` | Consola SaaS: crear gimnasios, vender/generar licencias |
| **Titan Fit Club — Admin (PRO)** | `admin` | `Gym123*` | Gimnasio completo (Bogotá, COP, tema Neon Lime) |
| **Titan Fit Club — Recepción** | `recepcion` | `Gym123*` | Permisos anti-robo (no puede eliminar ni anular ventas) |
| **Titan Fit Club — Entrenador** | `coach` | `Gym123*` | Acceso enfocado a rutinas, clases y evaluaciones |
| **PowerBarrio Gym — Admin (BARRIO)** | `barrio` | `Gym123*` | Segundo gimnasio aislado (Medellín, tema Naranja) |
