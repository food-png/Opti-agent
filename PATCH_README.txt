OptiAgent O6 patch (by Claude). Copy into the repo root D:\Optiagent.
NEW (10 files)
  src/lib/ownFile.ts  src/lib/directions.ts  src/lib/queryUi.ts
  src/components/DirectionsConfirm.tsx  src/components/OwnFileSection.tsx  src/components/QueryEstimator.tsx
  src/screens/screens-o6.css
  tests/lib/ownFile.test.ts  tests/lib/directions.test.ts  tests/lib/queryUi.test.ts
REPLACED (2 files, full files)
  src/screens/Homepage.tsx   (own CSV, directions confirm step, query estimator)
  src/state/appState.tsx     (adds clearDecision, on top of the O4 version)
Does NOT touch docs/STATUS.md: add the 2 lines from the chat yourself.
Then run: npm test   (expect 10 files, 100 tests)   and   npm run build
