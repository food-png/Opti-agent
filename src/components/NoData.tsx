/**
 * Shown on the five data screens while the data source is "none": the app has
 * nothing to display until the user asks for the SYNTHETIC sample.
 */

import { Link } from 'react-router-dom';

export default function NoData() {
  return (
    <div className="card no-data">
      <p>No data yet. Go to the Homepage and click Try sample data.</p>
      <p>
        <Link to="/" className="text-link">
          Homepage
        </Link>
      </p>
    </div>
  );
}
