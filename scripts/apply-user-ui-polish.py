#!/usr/bin/env python3
"""Applies the User-section UI polish (dark-mode fixes, readable text, tap targets,
empty-state buttons, accessibility). Safe to run more than once: it exits if already applied,
and it changes nothing if any expected line is missing.

Run from the project root:  python3 scripts/apply-user-ui-polish.py
"""
import re
import sys

DASH = 'src/app/(user)/index.tsx'
NAV = 'src/components/user-navigation.tsx'
LAYOUT = 'src/app/(user)/_layout.tsx'


def load(path):
    with open(path, encoding='utf-8') as f:
        return f.read()


def save(path, text):
    with open(path, 'w', encoding='utf-8') as f:
        f.write(text)


if 'Add your first expense' in load(DASH):
    print('Already applied. Nothing to do.')
    sys.exit(0)

SCALE = {9: 11, 10: 12, 11: 12.5, 12: 13, 13: 14, 14: 15}


def bump_font_sizes(text):
    def fix(match):
        raw = match.group(1)
        number = float(raw)
        number = int(number) if number.is_integer() else number
        return f'fontSize: {SCALE.get(number, raw)},'
    return re.sub(r'fontSize: (\d+(?:\.\d+)?),', fix, text)


def apply_pairs(text, pairs, path):
    for old, new, expected in pairs:
        found = text.count(old)
        if found != expected:
            print(f'STOPPED: {path}: expected {expected} match(es) but found {found} for:\n  {old[:90]!r}')
            print('Nothing was changed. Run `git status`, make sure the tree is clean, and send me this message.')
            sys.exit(1)
        text = text.replace(old, new)
    return text


CTA = '''              <Pressable
                onPress={() => router.push('%s' as any)}
                accessibilityRole="button"
                accessibilityLabel="%s"
                style={{ marginTop: 14, minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: COLORS.brand, alignItems: 'center', justifyContent: 'center' }}
              >
                <Text style={{ color: dark ? '#1b2a26' : '#ffffff', fontSize: 14, fontWeight: '800' }}>%s</Text>
              </Pressable>
'''

# ---------------- Dashboard ----------------
dash = load(DASH)

bars = re.search(r"\? '#0f766e'\s*:\s*'#a8d8d1'", dash)
if not bars:
    print('STOPPED: chart bar colour not found in the Dashboard. Nothing was changed.')
    sys.exit(1)
dash = dash[:bars.start()] + "? COLORS.brand : (dark ? '#3a5a52' : '#a8d8d1')" + dash[bars.end():]

dash = apply_pairs(dash, [
    ("color: (dark ? '#20443d' : '#b8e5dc'),", "color: '#b8e5dc',", 1),
    ("welcomeTitle: {\n    color: (dark ? '#1b2a26' : '#ffffff'),", "welcomeTitle: {\n    color: '#ffffff',", 1),
    ("color: (dark ? '#1f403a' : '#d4efea'),", "color: '#d4efea',", 1),
    ("welcomeMonth: {\n    color: (dark ? '#1b2a26' : '#ffffff'),", "welcomeMonth: {\n    color: '#ffffff',", 1),
    ("color: (dark ? '#1f403a' : '#c5e6e0'),", "color: '#c5e6e0',", 1),
    ("welcomeBadgeText: {\n    color: (dark ? '#1b2a26' : '#ffffff'),", "welcomeBadgeText: {\n    color: '#ffffff',", 1),
    ("borderBottomColor: '#f0f2f0',", "borderBottomColor: dark ? '#26352f' : '#f0f2f0',", 3),
    ("color: '#0b3d36',", "color: dark ? '#e6f4f1' : '#0b3d36',", 1),
    ("color: '#456b63',", "color: dark ? '#a9c9c1' : '#456b63',", 1),
    ("borderColor: '#c9e6df',", "borderColor: dark ? '#2e5a50' : '#c9e6df',", 1),
    ("borderColor: isSelected ? COLORS.brand : '#cbd3cf'",
     "borderColor: isSelected ? COLORS.brand : (dark ? '#3a4b44' : '#cbd3cf')", 1),
    ("backgroundColor: isSelected ? '#e6f4f1' : (dark ? '#1b2a26' : '#ffffff')",
     "backgroundColor: isSelected ? (dark ? '#203d36' : '#e6f4f1') : (dark ? '#1b2a26' : '#ffffff')", 1),
    ("backgroundColor: '#d8e0dc',", "backgroundColor: dark ? '#3a4b44' : '#d8e0dc',", 1),
    ("retryButton: {\n    alignSelf: 'flex-start',\n    marginTop: 10,\n    paddingVertical: 7,\n    paddingHorizontal: 13,",
     "retryButton: {\n    alignSelf: 'flex-start',\n    marginTop: 10,\n    minHeight: 44,\n    justifyContent: 'center',\n    paddingVertical: 10,\n    paddingHorizontal: 18,", 1),
    ("<Pressable onPress={onRefresh} style={styles.retryButton}>",
     '<Pressable onPress={onRefresh} style={styles.retryButton} accessibilityRole="button">', 1),
    ("<Pressable onPress={() => setSelectedCategoryIds(new Set(pickerOptions.map((category) => category.id)))} disabled={savingCategories}>",
     '<Pressable onPress={() => setSelectedCategoryIds(new Set(pickerOptions.map((category) => category.id)))} disabled={savingCategories} hitSlop={14} accessibilityRole="button">', 1),
    ("  scrollContent: {\n    paddingHorizontal: 20,\n    paddingTop: 12,\n    paddingBottom: 36,\n  },",
     "  scrollContent: {\n    width: '100%',\n    maxWidth: 760,\n    alignSelf: 'center',\n    paddingHorizontal: 20,\n    paddingTop: 12,\n    paddingBottom: 36,\n  },", 1),
    ("<Text style={styles.sectionTitle}>{title}</Text>",
     '<Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>', 1),
    ("<View style={styles.barChart}>",
     '''<View
              style={styles.barChart}
              accessible
              accessibilityRole="image"
              accessibilityLabel={`Spending over the last six months. ${monthLabels.map((item) => `${item.month}: ${peso(item.total)}`).join(', ')}`}
            >''', 1),
    ("<View style={styles.healthTrack}>",
     '<View style={styles.healthTrack} accessibilityRole="progressbar" accessibilityLabel="Budget used" accessibilityValue={{ min: 0, max: 100, now: Math.round(Math.min(budgetedExpensePercentage, 100)) }}>', 1),
    ("Your transactions will appear here when you start recording\n                expenses.\n              </Text>\n",
     "Your transactions will appear here when you start recording\n                expenses.\n              </Text>\n"
     + CTA % ('/(user)/expenses', 'Add your first expense', 'Add an expense'), 1),
    ("Your active category budgets will appear here.\n              </Text>\n",
     "Your active category budgets will appear here.\n              </Text>\n"
     + CTA % ('/(user)/budgets', 'Set a budget', 'Set a budget'), 1),
], DASH)
dash = bump_font_sizes(dash)

# ---------------- Navigation drawer / header ----------------
nav = apply_pairs(load(NAV), [
    ("handleMenuPress(item.label, item.path, item.available)\n                  }\n                  accessibilityRole=\"button\"\n",
     "handleMenuPress(item.label, item.path, item.available)\n                  }\n                  accessibilityRole=\"button\"\n                  accessibilityState={{ selected: isMenuItemActive(item.path) }}\n", 1),
    ("<View style={[styles.drawer, {", "<View accessibilityViewIsModal style={[styles.drawer, {", 1),
    ("minimumFontScale={0.78}\n        >{title}</Text>",
     "minimumFontScale={0.78}\n          accessibilityRole=\"header\"\n        >{title}</Text>", 1),
], NAV)
nav = bump_font_sizes(nav)

# ---------------- Layout spinner colour ----------------
layout = apply_pairs(load(LAYOUT), [('color="#2563EB"', 'color="#0f766e"', 1)], LAYOUT)

# Everything matched: write all files only now.
save(DASH, dash)
save(NAV, nav)
save(LAYOUT, layout)
print('Applied OK: 3 files updated.')
print('Next: npx tsc --noEmit   then   npx expo start -c')
