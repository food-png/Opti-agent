import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Shell from './components/Shell';
import Dashboard from './screens/Dashboard';
import Homepage from './screens/Homepage';
import Placeholder from './screens/Placeholder';
import { AppStateProvider } from './state/appState';
import './styles.css';

function App() {
  return (
    <AppStateProvider>
      <BrowserRouter>
        <Shell>
          <Routes>
            <Route path="/" element={<Homepage />} />
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/analysis" element={<Placeholder title="Analysis" hero="Waste table by group" />} />
            <Route
              path="/recommendations"
              element={<Placeholder title="Recommendations" hero="Candidate cost comparison" />}
            />
            <Route path="/timeline" element={<Placeholder title="Decision timeline" hero="Steps for one group" />} />
            <Route
              path="/activity"
              element={<Placeholder title="Agent activity" hero="Agent action log with the real VETO" />}
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Shell>
      </BrowserRouter>
    </AppStateProvider>
  );
}

export default App;
