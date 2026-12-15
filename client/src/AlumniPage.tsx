import { useEffect, useMemo, useState } from 'react';
import { publicAlumniProfiles, type AlumniProfileRecord } from './api';
import './alumni-page.css';

export function AlumniPage() {
  const [profiles, setProfiles] = useState<AlumniProfileRecord[]>([]);
  const [graduationYear, setGraduationYear] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    publicAlumniProfiles().then(({ profiles: results }) => {
      if (active) setProfiles(results);
    }).catch((loadError) => {
      if (active) setError(loadError instanceof Error ? loadError.message : 'Unable to load public alumni profiles');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const years = useMemo(() => [...new Set(profiles.map((profile) => profile.graduationYear))].sort((a, b) => b - a), [profiles]);
  const filteredProfiles = profiles.filter((profile) => !graduationYear || String(profile.graduationYear) === graduationYear);

  return <section className="alumni-page">
    <header><small>OUR GRADUATES</small><h1>Alumni</h1><p>Celebrate graduates whose profiles the school has approved for public listing.</p></header>
    <label>Graduation year<select value={graduationYear} onChange={(event) => setGraduationYear(event.target.value)}><option value="">All years</option>{years.map((year) => <option key={year} value={year}>{year}</option>)}</select></label>
    {error && <p className="alumni-page-error" role="alert">{error}</p>}
    {loading ? <p className="muted" role="status">Loading alumni…</p> : filteredProfiles.length ? <div className="alumni-profile-grid">{filteredProfiles.map((profile) => <article key={profile._id}>
      <small>CLASS OF {profile.graduationYear}</small><h2>{profile.userId.firstName} {profile.userId.lastName}</h2>
      {profile.formerClass && <p>Former class: {profile.formerClass}</p>}
      {profile.currentOccupation && <p>{profile.currentOccupation}</p>}
      {profile.location && <p>{profile.location}</p>}
      {profile.biography && <p>{profile.biography}</p>}
    </article>)}</div> : <p className="muted">{profiles.length ? 'No public alumni match this year.' : 'No public alumni profiles have been approved.'}</p>}
  </section>;
}
