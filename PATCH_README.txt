OptiAgent O4 patch (by Claude, 2026-12-24)
Copy into the repo root D:\Optiagent (same folders). It adds 8 files and replaces 3:

NEW
  src/lib/labels.ts
  src/lib/approval.ts
  src/components/DecisionBadge.tsx
  src/screens/Analysis.tsx
  src/screens/Recommendations.tsx
  src/screens/screens-o4.css
  tests/lib/labels.test.ts
  tests/lib/approval.test.ts
REPLACED (full files)
  src/state/appState.tsx   (adds ticks + approval state)
  src/App.tsx              (2 routes now use the real screens)
  docs/STATUS.md           (O4 = DONE, rules for Claude files)

Then run: npm test   (expect 7 files, 67 tests)   and   npm run build
