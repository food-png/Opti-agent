/**
 * The four screens that come in later tasks. Each shows its own title, its
 * hero title and, once the sample data is in use, "Built in a later task".
 */

import NoData from '../components/NoData';
import { useAppState } from '../state/appState';

interface PlaceholderProps {
  title: string;
  hero: string;
}

export default function Placeholder({ title, hero }: PlaceholderProps) {
  const { source } = useAppState();

  return (
    <div className="screen">
      <h1 className="page-title">{title}</h1>
      {source === 'sample' ? (
        <section className="card hero-card">
          <h2 className="hero-title">{hero}</h2>
          <p className="muted">Built in a later task</p>
        </section>
      ) : (
        <NoData />
      )}
    </div>
  );
}
