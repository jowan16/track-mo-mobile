#!/usr/bin/env python3
"""App-wide UI/UX review fixes for Track-Mo-Mobile (UI only, no logic changes).

  1. Admin palette -> Track-Mo teal (admin used indigo + cool slate; the rest of the app is teal/mint)
  2. Readable type scale on the remaining User + Admin screens (matches the Dashboard polish)
  3. Touch targets raised to 44px where they were 31-42px
  4. Content max-width on tablet / web for every page
  5. accessibilityRole="button" on Pressables that had none
  6. Type-only fix for the AdminShell `segments[1]` TypeScript error

Safe to run more than once. All edits are computed first and written only if everything matched.
Run from the project root:  python3 scripts/apply-ui-review-fixes.py
"""
import glob
import os
import re
import sys

if not os.path.isdir('src/app'):
    print('Run this from the project root (the folder that contains src/).')
    sys.exit(1)

USER = sorted(glob.glob('src/app/(user)/**/*.tsx', recursive=True)) + ['src/components/user-navigation.tsx']
ADMIN = sorted(glob.glob('src/app/(admin)/*.tsx')) + sorted(glob.glob('src/components/admin/*.tsx'))
ALL = [f for f in USER + ADMIN if os.path.exists(f)]

orig = {f: open(f, encoding='utf-8').read() for f in ALL}
new = dict(orig)
report = {}


def note(step, f):
    report.setdefault(step, []).append(f)


# ---------------------------------------------------------------- 1. admin palette
PALETTE = {
    '#4F46E5': '#0F766E', '#EEF2FF': '#E6F4F1', '#DDE3FF': '#CFE9E4', '#C7D2FE': '#BFE0D9',
    '#E8EAFE': '#DCEFEA', '#EEF0FB': '#E9F3F0', '#EEF0F7': '#EAF1EE', '#E9EBF4': '#E4ECE9',
    '#EEF0F5': '#EAF1EE', '#172033': '#14201C', '#64748B': '#4B5754', '#94A3B8': '#6B7A75',
    '#475569': '#4B5754', '#334155': '#30413A', '#E2E8F0': '#E4E8E5', '#CBD5E1': '#D4DCD8',
    '#F1F5F9': '#F1F5F3', '#F6F7FB': '#F6F7F5', '#F8FAFC': '#F8FAF9', '#EEF2F6': '#EEF3F1',
}
pal_re = re.compile('(' + '|'.join(re.escape(k) for k in PALETTE) + r')(?![0-9A-Fa-f])', re.I)
for f in ADMIN:
    t = pal_re.sub(lambda m: PALETTE[m.group(1).upper()], new[f])
    if t != new[f]:
        new[f] = t
        note('1 admin palette', f)

# ---------------------------------------------------------------- 2. type scale
MARK = '// ui-polish: type-scale'
SCALE = {9: 11, 10: 12, 11: 12.5, 12: 13, 13: 14, 14: 15}


def fmt(n):
    return str(int(n)) if float(n).is_integer() else str(n)


def bump(text):
    def fix(m):
        n = float(m.group(1))
        n = int(n) if n.is_integer() else n
        return f'fontSize: {fmt(SCALE.get(n, m.group(1)))}'
    text = re.sub(r'fontSize:\s*(\d+(?:\.\d+)?)(?=\s*[,}\n])', fix, text)

    # Keep line heights comfortable for the larger sizes (avoids clipped descenders).
    def lh(m):
        body = m.group(0)
        fs = re.search(r'fontSize:\s*(\d+(?:\.\d+)?)', body)
        l = re.search(r'lineHeight:\s*(\d+(?:\.\d+)?)', body)
        if not fs or not l:
            return body
        size, height = float(fs.group(1)), float(l.group(1))
        if height < size * 1.3:
            body = body.replace(l.group(0), f'lineHeight: {round(size * 1.4)}')
        return body
    return re.sub(r'\{[^{}]*\}', lh, text)


for f in ALL:
    t = new[f]
    already = (
        MARK in t
        or ('Add your first expense' in t and f.endswith('(user)/index.tsx'))
        or ('accessibilityViewIsModal' in t and f.endswith('user-navigation.tsx'))
    )
    if already:
        continue
    t2 = bump(t)
    new[f] = f'{MARK}\n' + t2
    note('2 type scale', f)

# ---------------------------------------------------------------- 3. touch targets (44px)
TARGETS = {
    'src/app/(admin)/audit.tsx': ['filterButton', 'pageButton'],
    'src/app/(admin)/categories.tsx': ['editButton', 'removeButton'],
    'src/app/(admin)/index.tsx': ['refreshButton'],
    'src/app/(admin)/users.tsx': ['dangerAction', 'successAction', 'primaryButton', 'cancelButton', 'pageButton'],
    'src/app/(user)/budgets.tsx': ['closeButton'],
    'src/app/(user)/expenses.tsx': ['pageButton', 'closeButton'],
    'src/app/(user)/index.tsx': ['signOutButton'],
    'src/app/(user)/reports/index.tsx': ['toggleButton', 'periodButton'],
    'src/components/admin/AdminShell.tsx': ['menuButton'],
}
for f, keys in TARGETS.items():
    if f not in new:
        continue
    t = new[f]
    for key in keys:
        m = re.search(r'(\n\s*' + key + r':\s*\{)([^{}]*)(\})', t)
        if not m:
            continue
        body = m.group(2)
        w = re.search(r'(?<![a-zA-Z])width:\s*(\d+)', body)
        h = re.search(r'(?<![a-zA-Z])height:\s*(\d+)', body)
        square = bool(w and h and w.group(1) == h.group(1))
        body = re.sub(r'((?:height|minHeight):\s*)(\d+)', lambda x: x.group(1) + ('44' if int(x.group(2)) < 44 else x.group(2)), body)
        if square:
            body = re.sub(r'((?<![a-zA-Z])(?:width|minWidth):\s*)(\d+)', lambda x: x.group(1) + ('44' if int(x.group(2)) < 44 else x.group(2)), body)
        t = t[:m.start(2)] + body + t[m.end(2):]
    if t != new[f]:
        new[f] = t
        note('3 touch targets', f)

# ---------------------------------------------------------------- 4. tablet / web max width
WIDTH = {
    'src/app/(user)/expenses.tsx': ('scrollContent', 760),
    'src/app/(user)/scan-receipt.tsx': ('content', 760),
    'src/app/(user)/archive.tsx': ('content', 760),
    'src/app/(user)/settings.tsx': ('content', 760),
    'src/app/(user)/category-dashboard.tsx': ('content', 760),
    'src/app/(user)/learn/financial-qa.tsx': ('content', 760),
    'src/app/(user)/learn/index.tsx': ('content', 760),
    'src/app/(user)/reports/export.tsx': ('content', 760),
    'src/app/(user)/reports/index.tsx': ('content', 760),
    'src/app/(user)/budgets.tsx': ('scrollContent', 760),
    'src/components/admin/AdminShell.tsx': ('bodyContent', 960),
}
for f, (key, width) in WIDTH.items():
    if f not in new:
        continue
    t = new[f]
    m = re.search(r'(\n\s*' + key + r':\s*\{)([^{}]*)(\})', t)
    if not m or 'maxWidth' in m.group(2):
        continue
    t = t[:m.end(1)] + f"\n    width: '100%',\n    maxWidth: {width},\n    alignSelf: 'center'," + t[m.end(1):]
    new[f] = t
    note('4 max width', f)


# ---------------------------------------------------------------- 5. accessibility roles
def add_roles(text):
    out, i, added = [], 0, 0
    while True:
        j = text.find('<Pressable', i)
        if j == -1:
            out.append(text[i:])
            break
        k = j + len('<Pressable')
        if k < len(text) and (text[k].isalnum() or text[k] == '_'):
            out.append(text[i:k])
            i = k
            continue
        depth, quote, p = 0, None, k
        while p < len(text):
            c = text[p]
            if quote:
                if c == '\\':
                    p += 1
                elif c == quote:
                    quote = None
            elif c in '\'"`':
                quote = c
            elif c == '{':
                depth += 1
            elif c == '}':
                depth -= 1
            elif c == '>' and depth == 0:
                break
            p += 1
        tag = text[k:p]
        out.append(text[i:k])
        if 'accessibilityRole' not in tag:
            out.append(' accessibilityRole="button"')
            added += 1
        out.append(tag)
        i = p
    return ''.join(out), added


for f in ALL:
    t, n = add_roles(new[f])
    if n:
        new[f] = t
        note('5 accessibility roles', f)

# ---------------------------------------------------------------- 6. type-only fix
shell = 'src/components/admin/AdminShell.tsx'
if shell in new and 'segments[1]' in new[shell] and '(segments as string[])[1]' not in new[shell]:
    new[shell] = new[shell].replace('segments[1]', '(segments as string[])[1]')
    note('6 typescript fix', shell)

# ---------------------------------------------------------------- write
changed = [f for f in ALL if new[f] != orig[f]]
if not changed:
    print('Already applied. Nothing to do.')
    sys.exit(0)
for f in changed:
    with open(f, 'w', encoding='utf-8') as fh:
        fh.write(new[f])
for step in sorted(report):
    print(f'{step}: {len(report[step])} file(s)')
print(f'Updated {len(changed)} file(s).')
print('Next: npx tsc --noEmit   then   npx expo start -c')
