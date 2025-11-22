# Design Guidelines: AI Property Management Dashboard

## Design Approach

**Selected Approach:** Design System - Material Design 3 / Modern SaaS Dashboard with high-contrast minimalism

**Justification:** Data-dense productivity application prioritizing clarity, efficiency, and professional aesthetics. Drawing inspiration from Linear's precision, Notion's information hierarchy, and modern property management interfaces.

**Core Principles:**
- Maximum contrast for accessibility and focus
- Minimal color palette with purposeful green accents
- Scannable data hierarchies
- Efficient workflows with clear interactive states

---

## Color System

### Light Mode
- **Background:** White (#FFFFFF)
- **Surface/Cards:** White (#FFFFFF) with subtle shadow
- **Text Primary:** Black (#000000)
- **Text Secondary:** Gray-700 (#374151)
- **Borders:** Gray-200 (#E5E7EB)
- **Interactive (buttons, links, highlights):** Green (#1a7f1f)
- **Interactive Hover:** Darker green (#156318)
- **Active/Selected States:** Green background with white text

### Dark Mode
- **Background:** Gray-950 (#030712)
- **Surface/Cards:** Gray-900 (#111827) with subtle shadow
- **Text Primary:** White (#FFFFFF)
- **Text Secondary:** Gray-300 (#D1D5DB)
- **Borders:** Gray-700 (#374151)
- **Interactive:** Green (#1a7f1f)
- **Interactive Hover:** Lighter green (#22c55e)
- **Active/Selected States:** Green background with black text

### Semantic Colors (High Contrast)
- **Warning/Alert:** Black text on white, bold border treatment
- **Status Indicators:** Green for positive/paid, Black for pending, Gray for neutral

---

## Typography

**Font Stack:** Inter (Google Fonts via CDN)

**Hierarchy:**
- **Dashboard Title:** text-3xl (28px), font-bold (700), tracking-tight
- **Section Headers:** text-xl (20px), font-semibold (600)
- **Card Titles:** text-base (16px), font-semibold (600)
- **Body Text:** text-sm (14px), font-normal (400), leading-relaxed
- **Data Values:** text-lg (18px), font-bold (700), tabular-nums
- **Labels:** text-xs (12px), font-medium (500), uppercase, tracking-wide
- **Timestamps:** text-sm (13px), font-normal (400)

---

## Layout System

**Spacing Primitives:** Tailwind units of 2, 4, 6, 8, 12, 16

**Application:**
- Component padding: p-6
- Card spacing: gap-6
- Section margins: mb-8 to mb-12
- Grid gaps: gap-6
- Button padding: px-6 py-3

**Grid Structure:**
- Sidebar: Fixed 240px, black background (light mode) / gray-900 (dark mode)
- Main content: flex-1 with max-w-7xl
- Dashboard cards: grid-cols-1 md:grid-cols-2 lg:grid-cols-3

---

## Component Library

### Navigation

**Sidebar:**
- Width: 240px fixed (hidden on mobile)
- Logo area: h-16, white logo on black (light), white on gray-900 (dark)
- Navigation links: Heroicons outline icons, px-4 py-2, rounded-lg
- Link states: Green background on active, green text on hover with black background transition
- High contrast: White text on dark sidebar

**Mobile Navigation:**
- Hamburger icon (top-left): Green on white
- Slide-out drawer: Full-height overlay, black background

### Dashboard Cards

**Statistics Cards:**
- rounded-xl, shadow-md
- White cards (light) / Gray-900 cards (dark)
- Border: 1px solid gray-200 (light) / gray-700 (dark)
- Hover: shadow-lg transition, subtle scale transform
- Structure: Label (uppercase, gray) → Large bold number (black/white) → Trend indicator (green if positive)

**Upcoming Events Card:**
- List items with left green accent border (border-l-4)
- Each event: Date badge (green bg, black text in light / white text in dark) + Property + Event type
- Spacing: space-y-4
- Hover: Entire row gets subtle green background tint

**Debtors Alert Card:**
- Table layout with bold headers
- Amount owed: Bold, large numerals
- Days overdue: Emphasized with green highlight if critical
- Hover states: Row highlight with green left border

### Action Buttons

**Primary Button Group:**
- Three buttons: [Upload File] [Voice Input] [Text Input]
- Green background (#1a7f1f), white text (light mode) / black text (dark mode)
- Rounded-lg, px-6 py-3, font-semibold
- Heroicons: document-arrow-up, microphone, chat-bubble-left-right
- Hover: Darker/lighter green with scale-105 transform
- Active: scale-95 transform
- Positioned below stats, centered, gap-4

**Secondary Actions:**
- White background, green border, green text (light)
- Gray-800 background, green border, green text (dark)
- Same padding and hover behaviors

### Forms & Inputs

**Text Input:**
- Border: 2px solid gray-200 (light) / gray-700 (dark)
- Focus: Green border, subtle green shadow
- Rounded-lg, p-4
- Placeholder: Gray-400 text

**File Upload Zone:**
- Border-2 border-dashed gray-300 (light) / gray-600 (dark)
- Hover: Green dashed border
- Center icon + text
- Click-to-browse: Green underlined text

### Data Display

**Property Table:**
- Desktop: Full table with borders
- Headers: Black background (light) / gray-800 (dark), white text, font-semibold
- Rows: Alternating subtle gray backgrounds for scannability
- Hover: Green left border-l-4, subtle green background tint
- Status badges: Rounded-full, px-3 py-1, text-xs, green for active/paid

**Modal/Preview:**
- Backdrop: Black with 80% opacity
- Panel: White (light) / Gray-900 (dark), max-w-4xl, rounded-xl, shadow-2xl
- Close button: Top-right, green on hover

---

## Responsive Behavior

**Mobile (<768px):**
- Hide sidebar, hamburger menu
- Stack all cards vertically
- Full-width buttons (gap-3 vertical)
- Tables convert to card layouts

**Tablet (768px-1024px):**
- Sidebar visible
- 2-column stats grid
- Stacked event/debtor sections

**Desktop (>1024px):**
- Full layout with sidebar
- 3-column stats grid
- Side-by-side sections
- Spacious padding (p-8 on main content)

---

## Images & Icons

**Icons:** Heroicons (outline for navigation, solid for buttons) - CDN link
**Avatars:** 32px circular placeholders for tenant profiles - grayscale photos with green active status dot
**Document Previews:** Thumbnails with aspect-ratio-auto, max-h-48, border-2, click-to-expand with green border on hover
**No hero image** - functional dashboard focused on data and actions