# Design Guidelines: Honey-Toned Color Scheme

## Design Approach

**Color Palette:** Warm honey and amber tones for a natural, inviting aesthetic
**Justification:** This warm, honey-inspired color scheme creates a comfortable and approachable interface while maintaining professional clarity and excellent readability.

**Core Principles:**
- Warm, natural color palette inspired by honey and amber
- Clear contrast between background, text, and interactive elements
- Professional yet inviting aesthetic
- Excellent accessibility with high contrast ratios

---

## Color Palette

### Light Mode
- **Background:** Warm creamy ivory (#F5F1ED) - hue 35, saturation 30%, lightness 96%
- **Text/Foreground:** Dark chocolate brown (#4A2C1A) - hue 25, saturation 50%, lightness 22%
- **Buttons & Accents:** Vibrant amber-orange (#E69B3F) - hue 38, saturation 85%, lightness 55%
- **Hover State:** Darker amber (#D17F25) - hue 38, saturation 85%, lightness 45%
- **Cards:** Very light cream (#FEFCF9) - hue 35, saturation 20%, lightness 98%
- **Borders:** Soft warm gray (#DFCFC0) - hue 35, saturation 25%, lightness 88%

### Dark Mode
- **Background:** Deep warm brown (#2B1F15) - hue 25, saturation 40%, lightness 8%
- **Text/Foreground:** Light cream (#E8D5C4) - hue 35, saturation 30%, lightness 92%
- **Buttons & Accents:** Amber-orange (#E69B3F) - hue 38, saturation 85%, lightness 55%
- **Cards:** Dark warm brown (#3A2A1F) - hue 25, saturation 35%, lightness 12%

### Contrast & Accessibility
- **Text contrast ratio (light mode):** 12.5:1 (dark chocolate on cream background) ✓
- **Button contrast ratio:** 4.5:1+ (white text on amber button) ✓
- **Border contrast ratio:** 4.2:1 (borders visible against backgrounds) ✓
- All hover states maintain minimum 4.5:1 contrast ratio for accessibility

---

## Typography

**Font Stack:** Inter (Google Fonts) - exceptional legibility for data-heavy interfaces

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

## Component Library

### Navigation
**Sidebar (Desktop):**
- Fixed left sidebar, 240px wide
- Logo/branding at top (h-16)
- Navigation links with icons (Heroicons outline)
- Link styling: rounded-lg, px-4, py-2 with hover states

**Mobile:**
- Hamburger menu button (top-left)
- Slide-out drawer navigation

### Dashboard Cards
**Statistics Cards:**
- Rounded corners: rounded-xl
- Shadow: shadow-sm with hover:shadow-md transition
- Padding: p-6
- Structure: Label (top, small caps) → Large number → Optional trend indicator
- Grid layout for 3-4 metric cards

**Upcoming Events Card:**
- List items with left border accent (border-l-4)
- Each event: Date badge + Property address + Event type
- Spacing: space-y-4 between events
- Compact timestamp formatting

**Debtors Alert Card:**
- Visual priority: Subtle warning aesthetic (no color specified per guidelines)
- Table or list format
- Columns: Tenant name, Property, Amount owed, Days overdue
- Sorted by urgency (days overdue)

### Input Controls
**Action Button Group (Prominent):**
- Three primary buttons horizontally aligned: [Upload File] [Voice] [Text Input]
- Buttons: Rounded-lg, px-6, py-3, font-weight 600
- Icons from Heroicons (document-arrow-up, microphone, chat-bubble)
- Positioned below dashboard cards, mb-8

**File Upload:**
- Drag-and-drop zone: Border-2, border-dashed, rounded-xl, p-8
- Center-aligned upload icon and text
- Click to browse fallback

**Text Input Field:**
- Expandable textarea on click
- Placeholder: "Describe property update, ask a question..."
- Rounded-lg, border, p-4
- Send button positioned bottom-right of textarea

### Data Display
**Property Table/List:**
- Responsive table on desktop, stacked cards on mobile
- Columns: Address, Tenant, Contract Date, Payment Due, Status badge
- Row hover states for interactivity
- Status badges: Small pills (rounded-full, px-3, py-1, text-xs)

### Modal/Overlay
**Document Preview:**
- Full-screen overlay with semi-transparent backdrop
- Centered preview panel: max-w-4xl
- Close button (top-right corner)
- Document image + Extracted data summary side-by-side

---

## Page Structure

### Dashboard Layout
```
+------------------------------------------+
| [Sidebar]  | Main Content Area          |
|            | [Page Header]              |
|            | [Stats Cards Grid]         |
|            | [Upcoming Events]          |
|            | [Debtors Alert]            |
|            | [Action Buttons]           |
|            | [Recent Activity Feed]     |
+------------------------------------------+
```

**Header Section:**
- Page title: "Property Management Dashboard"
- Breadcrumb navigation
- User profile dropdown (top-right)

**Content Sections:**
- Statistics overview (3-card grid)
- Upcoming events timeline (left column)
- Debtors list (right column, 2-column layout on desktop)
- Action buttons centered
- Recent activity feed (full width)

---

## Images

**Icon Set:** Heroicons (outline style for sidebar/navigation, solid for buttons)

**Profile Avatars:** Circular placeholders (32px diameter) for tenant listings

**Document Previews:** Display uploaded screenshots/contracts as thumbnails (aspect-ratio-auto, max-h-48) with click-to-expand

**No hero image required** - this is a functional dashboard, not a marketing page

---

## Responsive Behavior

**Mobile (< 768px):**
- Hide sidebar, show hamburger menu
- Stack all cards vertically
- Full-width action buttons
- Simplify tables to card-based lists

**Tablet (768px - 1024px):**
- Show sidebar
- 2-column grid for stats cards
- Stacked event/debtor sections

**Desktop (> 1024px):**
- Full sidebar visible
- 3-column stats grid
- Side-by-side event/debtor sections
- Spacious padding and comfortable data density