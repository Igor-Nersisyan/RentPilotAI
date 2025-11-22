# Design Guidelines: AI Property Management Dashboard

## Design Approach

**Selected Approach:** Minimalist Black/White with Orange Accents
**Justification:** Clean, professional interface prioritizing clarity and data legibility. Minimal color palette reduces cognitive load, while vibrant orange accents draw attention to actionable elements and important interactions.

**Core Principles:**
- Minimalist aesthetics: pure white backgrounds, pure black text
- High contrast for accessibility and clarity
- Orange (#FF9500 / 25° 95% 53%) for all interactive elements and calls-to-action
- Consistent hover/active states using elevation system (no color changes)
- Professional business aesthetic

---

## Color Palette

### Light Mode
- **Background:** Pure White (0° 0% 100%)
- **Foreground/Text:** Pure Black (0° 0% 0%)
- **Cards:** Off-white (0° 0% 98%) with subtle borders (0° 0% 88%)
- **Primary/Accent:** Orange (25° 95% 53%) - used for buttons, active states, important elements
- **Secondary:** Dark Gray (0° 0% 20%) - for alternative buttons
- **Muted:** Light Gray (0° 0% 85%) for muted text, 0° 0% 40% for muted foreground
- **Borders:** Light Gray (0° 0% 90%)
- **Input Fields:** Light Gray (0° 0% 80%)
- **Destructive:** Red (0° 84% 60%)

### Dark Mode
- **Background:** Pure Black (0° 0% 0%)
- **Foreground/Text:** Pure White (0° 0% 100%)
- **Cards:** Very Dark Gray (0° 0% 6%) with borders (0° 0% 12%)
- **Sidebar:** Very Dark Gray (0° 0% 6%)
- **Primary/Accent:** Orange (25° 95% 53%) - same vibrant orange
- **Secondary:** Light Gray (0° 0% 80%)
- **Muted:** Dark Gray (0° 0% 15%) for backgrounds, 0° 0% 60% for text
- **Borders:** Dark Gray (0° 0% 15%)
- **Input Fields:** Dark Gray (0° 0% 20%)
- **Destructive:** Red (0° 84% 60%)

### Contrast Requirements
- **Text on Background:** 100% contrast (black on white / white on black)
- **Buttons:** Orange text on white (light mode) or orange on dark gray (dark mode)
- **Hover States:** Uses elevation system - DO NOT change colors on hover
- **Borders:** Always visible with minimum 10% contrast from their background
- **Disabled States:** Use muted colors (40% contrast)

---

## Typography

**Font Stack:** Inter (Google Fonts) - exceptional legibility

**Hierarchy:**
- Dashboard Title: 28px, font-weight 700, tracking tight
- Section Headers: 20px, font-weight 600
- Card Titles: 16px, font-weight 600
- Body Text: 14px, font-weight 400, line-height 1.5
- Data Values (numbers/amounts): 18px, font-weight 700, tabular-nums
- Labels/Meta: 12px, font-weight 500, uppercase tracking-wide
- Timestamps: 13px, font-weight 400

---

## Layout System

**Spacing Units:** Tailwind units of 2, 4, 6, 8, 12, 16 for consistent rhythm
- Component internal padding: p-4 to p-6
- Card spacing: gap-6
- Section margins: mb-8 to mb-12
- Dashboard grid gaps: gap-6

**Grid Structure:**
- Sidebar: Fixed 240px width (hidden on mobile)
- Main content: Responsive flex-1 with max-w-7xl container
- Dashboard cards: grid-cols-1 md:grid-cols-2 lg:grid-cols-3
- Event list: Single column, full width

---

## Interactive Elements

### Buttons
**Primary (Orange):** 
- Background: Orange (25° 95% 53%)
- Text: White (light mode) / Black (dark mode)
- Hover: Uses elevation system - NO color change

**Secondary (Black/Gray):**
- Background: Dark Gray (light) / Light Gray (dark)
- Text: White (light mode) / Black (dark mode)
- Hover: Uses elevation system

**Outline (Bordered):**
- Border: Orange or Gray
- Background: Transparent
- Text: Black (light) / White (dark)
- Hover: Uses elevation system

### States
- **Default:** No elevation
- **Hover:** Subtle elevation (hover-elevate class)
- **Active/Pressed:** Stronger elevation (active-elevate-2 class)
- **Disabled:** Muted colors (40% opacity)
- **Focus:** Orange ring

### Links
- Default: Orange text
- Hover: Elevated appearance (not color change)
- Active/Current page: Orange with underline

---

## Component Library

### Navigation
**Sidebar (Desktop):**
- Fixed left sidebar, light background
- Dark text
- Orange highlight for active items
- Subtle borders
- Clean spacing

**Mobile:**
- Hamburger menu (orange icon)
- Slide-out drawer navigation

### Cards
**Statistics Cards:**
- White/Off-white background
- Thin border (1px light gray)
- Padding: p-6
- Structure: Label (gray text) → Large number (black) → Optional trend
- Hover: Subtle shadow elevation
- Orange accent on important metrics

**Content Cards:**
- Clean white/dark gray backgrounds
- Subtle border
- Orange action buttons
- No shadows unless elevated on hover

### Tables/Lists
- Clean borders
- White/off-white rows
- Orange hover highlighting (via elevation)
- No unnecessary visual weight
- Clear contrast for data

### Input Controls
**Text Inputs:**
- Light gray border
- White/dark gray background
- Black text
- Orange focus ring
- Placeholder: muted gray

**Dropdowns/Selects:**
- Orange primary accent
- Clean borders
- Elevation on open

**Checkboxes/Radio:**
- Orange when checked
- Gray border when unchecked

---

## Elevation System

The application uses a consistent elevation system for hover and active states:

- **hover-elevate**: Subtle elevation on hover (used for interactive elements)
- **active-elevate-2**: Stronger elevation on press/active (used for feedback)
- **toggle-elevate**: For toggle buttons that need elevated state

⚠️ **Important:** Never add additional hover colors like `hover:bg-*`. The elevation system provides contrast automatically.

---

## Status Colors

- **Paid/Success:** Green (used in charts, badges)
- **Pending/Warning:** Orange (25° 95% 53%) - primary accent
- **Overdue/Error:** Red (0° 84% 60%)
- **Default/Info:** Gray (0° 0% 50%)

---

## Responsive Behavior

**Mobile (< 768px):**
- Hide sidebar, show hamburger menu
- Stack all cards vertically
- Full-width action buttons
- Touch-friendly button sizes

**Tablet (768px - 1024px):**
- Show sidebar (collapsible)
- 2-column grid for stats
- Comfortable padding

**Desktop (> 1024px):**
- Full sidebar visible
- 3-column stats grid
- Spacious padding
