---
name: Precision Telemetry System
colors:
  surface: '#f8f9ff'
  surface-dim: '#cbdbf5'
  surface-bright: '#f8f9ff'
  surface-container-lowest: '#ffffff'
  surface-container-low: '#eff4ff'
  surface-container: '#e5eeff'
  surface-container-high: '#dce9ff'
  surface-container-highest: '#d3e4fe'
  on-surface: '#0b1c30'
  on-surface-variant: '#434655'
  inverse-surface: '#213145'
  inverse-on-surface: '#eaf1ff'
  outline: '#747686'
  outline-variant: '#c4c5d7'
  surface-tint: '#2151da'
  primary: '#0037b0'
  on-primary: '#ffffff'
  primary-container: '#1d4ed8'
  on-primary-container: '#cad3ff'
  inverse-primary: '#b7c4ff'
  secondary: '#565e74'
  on-secondary: '#ffffff'
  secondary-container: '#dae2fd'
  on-secondary-container: '#5c647a'
  tertiary: '#004f35'
  on-tertiary: '#ffffff'
  tertiary-container: '#006948'
  on-tertiary-container: '#76eab6'
  error: '#ba1a1a'
  on-error: '#ffffff'
  error-container: '#ffdad6'
  on-error-container: '#93000a'
  primary-fixed: '#dce1ff'
  primary-fixed-dim: '#b7c4ff'
  on-primary-fixed: '#001551'
  on-primary-fixed-variant: '#0039b5'
  secondary-fixed: '#dae2fd'
  secondary-fixed-dim: '#bec6e0'
  on-secondary-fixed: '#131b2e'
  on-secondary-fixed-variant: '#3f465c'
  tertiary-fixed: '#85f8c4'
  tertiary-fixed-dim: '#68dba9'
  on-tertiary-fixed: '#002114'
  on-tertiary-fixed-variant: '#005137'
  background: '#f8f9ff'
  on-background: '#0b1c30'
  surface-variant: '#d3e4fe'
typography:
  display-lg:
    fontFamily: Geist
    fontSize: 32px
    fontWeight: '600'
    lineHeight: 40px
    letterSpacing: -0.02em
  display-lg-mobile:
    fontFamily: Geist
    fontSize: 24px
    fontWeight: '600'
    lineHeight: 32px
    letterSpacing: -0.01em
  headline-md:
    fontFamily: Geist
    fontSize: 20px
    fontWeight: '600'
    lineHeight: 28px
    letterSpacing: -0.015em
  headline-sm:
    fontFamily: Geist
    fontSize: 16px
    fontWeight: '500'
    lineHeight: 24px
    letterSpacing: -0.01em
  metric-xl:
    fontFamily: JetBrains Mono
    fontSize: 28px
    fontWeight: '500'
    lineHeight: 32px
    letterSpacing: -0.02em
  metric-lg:
    fontFamily: JetBrains Mono
    fontSize: 20px
    fontWeight: '500'
    lineHeight: 24px
    letterSpacing: -0.01em
  body-default:
    fontFamily: JetBrains Mono
    fontSize: 13px
    fontWeight: '400'
    lineHeight: 20px
    letterSpacing: 0em
  body-sm:
    fontFamily: JetBrains Mono
    fontSize: 11px
    fontWeight: '400'
    lineHeight: 16px
    letterSpacing: 0.01em
  label-mono:
    fontFamily: JetBrains Mono
    fontSize: 10px
    fontWeight: '500'
    lineHeight: 14px
    letterSpacing: 0.05em
rounded:
  sm: 0.125rem
  DEFAULT: 0.25rem
  md: 0.375rem
  lg: 0.5rem
  xl: 0.75rem
  full: 9999px
spacing:
  gutter: 1rem
  gutter-mobile: 0.5rem
  margin: 1.5rem
  margin-mobile: 0.75rem
  space-xs: 0.25rem
  space-sm: 0.5rem
  space-md: 0.75rem
  space-lg: 1rem
  space-xl: 1.5rem
---

## Brand & Style

This design system embodies the rigor, precision, and clarity of modern scientific instrumentation. Designed for research laboratories, industrial IoT infrastructure, and mission-critical telemetry monitoring, the visual language draws heavily from Swiss technical typography, laboratory measurement consoles, and high-density computing interfaces.

### Core Tenets
- **Instrument-Grade Precision:** Every pixel, boundary, and label communicates deterministic certainty. Visual noise is aggressively eliminated in favor of high-contrast data legibility.
- **Micro-Structured Density:** Information density is treated as a feature, not a compromise. Data tables, sparklines, and channel readouts are organized through crisp sub-pixel grid lines and strict structural rhythm.
- **Scientific Neutrality:** The surface architecture rests on clean, cold-cast whites and muted slates. Vibrant scientific blue acts as the singular navigational focus, while status signals (emerald, amber, crimson) are reserved strictly for operational state changes.

## Colors

The palette reproduces the high-visibility ergonomics of high-end optical and electrical measurement hardware under bright cleanroom lighting.

### Functional Roles
- **Primary (`#1D4ED8`):** Deep Scientific Blue. Used for selected telemetry channels, active control toggles, interactive vector paths, and authoritative callouts.
- **Secondary (`#0F172A`):** Deep Slate Black. Used for primary scalar values, metric readouts, and core hierarchical typography.
- **Tertiary (`#059669`):** Stable Emerald. Signifies nominal sensor status, operational locks, and verified calibration sequences.
- **Neutral (`#64748B`):** Instrument Slate. Utilized for secondary telemetry units, structural grid demarcation lines (`#E2E8F0`), muted headers, and axis tick labels.

### Operational Indicators
- **Nominal / Nominal-Active:** `#059669` (surface fill: `#ECFDF5`)
- **Warning / Deviation:** `#D97706` (surface fill: `#FFFBEB`)
- **Critical / Limit Breached:** `#DC2626` (surface fill: `#FEF2F2`)
- **Canvas Base:** `#FFFFFF` with secondary panel containers set to `#F8FAFC`.

## Typography

The typographic hierarchy establishes clear structural bifurcation between descriptive interface labels and exact data payloads.

- **Geist (Headlines & Interface Chrome):** Provides cold, neutral, geometric clarity for structural framing, tab hierarchies, and modal contexts.
- **JetBrains Mono (Data Payload, Units, Timestamps, Tables):** Every quantitative output, streaming vector, coordinate parameter, and axis label renders in monospaced glyphs to ensure strict vertical tabular alignment and zero character-width jitter during real-time telemetry streaming.
- **Tabular Numerics:** Monospaced figures must be enforced on all numeric values to guarantee optical stability across high-frequency visual updates.

## Layout & Spacing

Layouts conform to a dense, structured 12-column telemetry grid designed to fill 100% of the display viewport without unbounded horizontal overflow.

### Model & Breakpoints
- **Desktop (≥ 1280px):** 12 columns, fixed 16px (`1rem`) gutters, 24px (`1.5rem`) outer margin. Dashboards default to modular rack layouts with split master-detail viewports.
- **Tablet (768px – 1279px):** 8 columns, 12px gutters, 16px outer margins. Secondary visualizers fold below primary telemetry streams.
- **Mobile (< 768px):** 4 columns, 8px (`0.5rem`) gutters, 12px (`0.75rem`) margins. Multi-channel streams collapse into single-axis stacked cards.

### Density Rules
Padding within cards and analytical modules adheres to a tight 8px-to-12px inner boundary to maximize visual field efficiency. Vertical whitespace never exceeds `space-xl` in operational dashboards.

## Elevation & Depth

Visual separation in this system relies on high-resolution outlines and tonal layering rather than ambient drop shadows, maintaining an uncompromisingly flat, instrument-grade plane.

### Elevation Layers
- **Surface Level 0 (Base Canvas):** Pure white (`#FFFFFF`) or subdued engineering slate (`#F8FAFC`).
- **Surface Level 1 (Sensor Cards, Visualizers, Dock Panels):** `#FFFFFF` bordered with a crisp `1px solid #E2E8F0`. No shadow.
- **Surface Level 2 (Floating Overlays, Tooltips, Channel Selectors):** `#FFFFFF` encapsulated by `1px solid #CBD5E1` combined with an ultra-subtle, non-diffuse focus shadow: `0 2px 4px rgba(15, 23, 42, 0.06)`.
- **Channel Hierarchy:** Active or focused panels swap their default slate border for an exact `1px solid #1D4ED8` keyline to denote control engagement.

## Shapes

The design system enforces a precise, soft-cornered structural silhouette (`roundedness: 1`).

- **Base Radius (0.25rem / 4px):** Applied to telemetry metric blocks, table cell wrappers, inputs, buttons, and telemetry indicator chips. This maintains the clean, precision-milled appearance of laboratory chassis.
- **Large Radius (0.5rem / 8px):** Applied exclusively to major parent viewport containers, graph canvas wrappers, and floating parameter panels.
- **Prohibited:** Full-radius pill shapes and circular cards are strictly prohibited; elements must remain rectangular and architecturally grounded to honor tabular constraints.

## Components

### Buttons & Channel Controls
- **Primary Action:** Solid `#1D4ED8` background, `#FFFFFF` JetBrains Mono text (11px, weight: 500, uppercase), 4px border-radius, `0.25rem 0.75rem` padding. Hover: `#1E40AF`. Active: `#1E3A8A`.
- **Secondary / Peripheral Control:** `#FFFFFF` background with `1px solid #E2E8F0` border, `#0F172A` text. Hover: `#F8FAFC` and border `#CBD5E1`.
- **Tool / Trigger Button:** Compact square aspect ratio (28px × 28px or 32px × 32px) with centered SVG technical icon and micro-stroke.

### Status Indicators & Chips
- **Telemetry Chips:** Flat rectangular pills with 4px corner radius. Composed of an inner 6px circular status beacon beside tabular monospace text (10px).
  - *Nominal:* Background `#ECFDF5`, text `#065F46`, beacon `#059669`.
  - *Warning:* Background `#FFFBEB`, text `#92400E`, beacon `#D97706`.
  - *Critical:* Background `#FEF2F2`, text `#991B1B`, beacon `#DC2626`.

### Sensor & Metric Cards
- White `#FFFFFF` surface enclosed by a 1px border (`#E2E8F0`).
- Header displays Geist title in slate (`#64748B`, 11px uppercase) left-aligned, with right-aligned channel ID in JetBrains Mono (`CH-04`, `#94A3B8`).
- Central numeric readouts render in `metric-xl` or `metric-lg` using JetBrains Mono, coupled with a secondary base unit (`ppm`, `hPa`, `mV`) styled in `#64748B`.

### Time-Series Graphs & Telemetry Plots
- Background canvas matches panel surface (`#FFFFFF`).
- Grid lines rendered with 1px dotted `#E2E8F0`.
- Data lines utilize 1.5px continuous vector strokes in Primary Blue (`#1D4ED8`) or Amber/Emerald for multi-channel comparisons. Fill gradients beneath curves are restricted to 4% opacity to prevent optical occlusions.

### Data Tables & Logs
- Monospaced rows with zero alternating striping; visual separation achieved solely through a `1px solid #F1F5F9` bottom divider.
- Row hover initiates subtle `#F8FAFC` highlight. Cell padding set strictly to `6px 12px` for maximum high-density scan speed.