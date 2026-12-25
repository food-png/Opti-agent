import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import Shell from './components/Shell';
import Activity from './screens/Activity';
import Analysis from './screens/Analysis';
import Dashboard from './screens/Dashboard';
import Homepage from './screens/Homepage';
import Recommendations from './screens/Recommendations';
import Timeline from './screens/Timeline';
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
            <Route path="/analysis" element={<Analysis />} />
            <Route path="/recommendations" element={<Recommendations />} />
            <Route path="/timeline" element={<Timeline />} />
            <Route path="/activity" element={<Activity />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Shell>
      </BrowserRouter>
    </AppStateProvider>
  );
}

export default App;
