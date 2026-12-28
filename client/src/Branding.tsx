import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getBranding,
  saveBranding,
  themePresets,
  type BrandEditor,
  type SchoolLogo,
  type SchoolSettings,
  type ThemePresetId,
} from './api';
import './branding.css';

function contrast(colour: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(colour.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05);
}

async function resize(file: File) {
  if (
    !['image/png', 'image/jpeg', 'image/webp'].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  )
    throw Error('Choose a PNG, JPEG or WebP up to 5 MB.');
  const img = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    for (const size of [420, 300, 200]) {
      const scale = Math.min(1, size / Math.max(img.width, img.height));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const value = canvas.toDataURL('image/png');
      if (value.length <= 280000) return value;
    }
    throw Error('Choose a smaller image.');
  } finally {
    img.close();
  }
}
type Asset = 'logo' | 'reportSignature' | 'reportStamp';
export function Branding({
  apply,
}: {
  apply: (settings: SchoolSettings, logo: SchoolLogo | null) => void;
}) {
  const [saved, setSaved] = useState<BrandEditor>();
  const [draft, set] = useState<BrandEditor>();
  const [error, fail] = useState('');
  const [notice, tell] = useState('');
  const [busy, wait] = useState(false);
  const [report, showReport] = useState(false);
  useEffect(() => {
    let live = true;
    getBranding()
      .then((b) => {
        if (live) {
          for(const key of ['primary','accent'] as const){const value=b.palette[key];if(value.length===4)b.palette[key]='#'+value.slice(1).split('').map(c=>c+c).join('')}
          setSaved(b);
          set(b);
        }
      })
      .catch(() => {
        if (live) fail('Unable to load branding. Refresh to try again.');
      });
    return () => {
      live = false;
    };
  }, []);
  if (!draft || !saved)
    return <p role="status">{error || 'Loading school branding…'}</p>;
  const b = draft,
    original = saved;
  const url = location.origin + '/login?school=' + encodeURIComponent(b.code);
  const { primary, accent } = b.palette;
  const readable = [primary, accent].every((c) => contrast(c) >= 4.5);
  function change(patch: Partial<BrandEditor>) {
    set({ ...b, ...patch });
    fail('');
    tell('');
  }
  function asset(key: Asset, title: string) {
    return (
      <div className="brand-asset">
        {b[key] ? (
          <img src={b[key]} alt={title} />
        ) : (
          <span>{key === 'logo' ? b.schoolName[0] : '+'}</span>
        )}
        <label>
          {title}
          <input
            aria-label={title}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              wait(true);
              try {
                change({ [key]: await resize(file) });
              } catch (err) {
                fail(
                  err instanceof Error
                    ? err.message
                    : 'Image could not be read.',
                );
              } finally {
                wait(false);
              }
            }}
          />
        </label>
        {b[key] && (
          <button type="button" onClick={() => change({ [key]: '' })}>
            Remove
          </button>
        )}
      </div>
    );
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!readable || busy) return;
    wait(true);
    fail('');
    tell('');
    try {
      const { settings } = await saveBranding({
        schoolName: b.schoolName,
        tagline: b.tagline,
        themePreset: b.themePreset,
        primary,
        accent,
        ...(b.logo !== original.logo ? { brandLogo: b.logo } : {}),
        ...(b.reportSignature !== original.reportSignature
          ? { reportSignature: b.reportSignature }
          : {}),
        ...(b.reportStamp !== original.reportStamp
          ? { reportStamp: b.reportStamp }
          : {}),
      });
      const next = { ...b, ...settings };
      setSaved(next);
      set(next);
      apply(
        settings,
        b.logo ? { url: b.logo, altText: settings.schoolName + ' logo' } : null,
      );
      tell('School branding saved.');
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Unable to save branding.');
    } finally {
      wait(false);
    }
  }
  return (
    <form className="brand-work" onSubmit={save}>
      <div className="brand-heading">
        <div>
          <h2>School branding</h2>
          <p>Preview your changes before publishing them to {b.code}.</p>
        </div>
        <div>
          <button
            type="button"
            disabled={busy || saved === draft}
            onClick={() => {
              set(saved);
              fail('');
              tell('');
            }}
          >
            Discard
          </button>
          <button
            className="brand-save"
            disabled={!readable || busy || saved === draft}
          >
            {busy ? 'Please wait…' : 'Save changes'}
          </button>
        </div>
      </div>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="brand-columns">
        <fieldset disabled={busy}>
          <section>
            <h3>School identity</h3>
            <label>
              School name
              <input
                required
                minLength={2}
                maxLength={120}
                value={b.schoolName}
                onChange={(e) => change({ schoolName: e.target.value })}
              />
            </label>
            <label>
              Motto or tagline
              <input
                required
                maxLength={150}
                value={b.tagline}
                onChange={(e) => change({ tagline: e.target.value })}
              />
            </label>
            {b.media && asset('logo', 'School logo')}
            <p>
              PNG, JPEG or WebP · Up to 5 MB. A transparent background works
              best.
            </p>
            <Link to="/admin/setup">
              Edit school contacts in School setup →
            </Link>
          </section>
          <section>
            <h3>School colours</h3>
            <div className="brand-presets">
              {(Object.keys(themePresets) as ThemePresetId[]).map((id) => {
                const preset = themePresets[id];
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={b.themePreset === id}
                    onClick={() =>
                      change({ themePreset: id, palette: preset.palette })
                    }
                  >
                    <i style={{ background: preset.palette.primary }} />
                    <i style={{ background: preset.palette.accent }} />
                    {preset.name}
                  </button>
                );
              })}
            </div>
            <div className="brand-colours">
              {(['primary', 'accent'] as const).map((k) => (
                <label key={k}>
                  {k === 'primary' ? 'Primary' : 'Accent'}
                  <span>
                    <input
                      type="color"
                      value={b.palette[k]}
                      onChange={(e) =>
                        change({
                          palette: { ...b.palette, [k]: e.target.value },
                        })
                      }
                    />
                    {b.palette[k].toUpperCase()}
                  </span>
                </label>
              ))}
            </div>
            {!readable && (
              <p role="alert">
                Choose darker colours so white text has at least 4.5 to 1
                contrast.
              </p>
            )}
          </section>
          {b.owner && (
            <section>
              <h3>Report card approval</h3>
              <p>
                Optional. These images appear on all accessible published report
                cards, including past terms. Recipients can copy them. Only
                upload images authorised for distribution.
              </p>
              {asset('reportSignature', 'Principal’s signature')}
              {asset('reportStamp', 'School stamp')}
            </section>
          )}
        </fieldset>
        <div className="brand-right">
          <section>
            <div className="brand-tabs">
              {['Sign in', 'Report card'].map((tab, i) => (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={report === !!i}
                  onClick={() => showReport(!!i)}
                >
                  {tab}
                </button>
              ))}
            </div>
            <div
              className="brand-preview"
              style={{ background: b.palette.background }}
            >
              <div style={{ borderTop: '5px solid ' + primary }}>
                {b.logo ? (
                  <img src={b.logo} alt="School crest" />
                ) : (
                  <b style={{ background: primary }}>{b.schoolName[0]}</b>
                )}
                <strong style={{ color: primary }}>{b.schoolName}</strong>
                <p>{b.tagline}</p>
                {report ? (
                  <>
                    <small style={{ color: accent }}>STUDENT REPORT CARD</small>
                    <div className="brand-sample">
                      <span>Subject</span>
                      <span>Grade</span>
                      <span>Mathematics</span>
                      <span>A</span>
                      <span>English</span>
                      <span>B</span>
                    </div>
                    <div className="brand-marks">
                      {b.reportStamp && (
                        <img src={b.reportStamp} alt="Stamp preview" />
                      )}
                      {b.reportSignature && (
                        <img src={b.reportSignature} alt="Signature preview" />
                      )}
                    </div>
                    <p>Administrator</p>
                  </>
                ) : (
                  <>
                    <small style={{ color: accent }}>
                      SCHOOL PORTAL · {b.code}
                    </small>
                    <span>Email or student login code</span>
                    <span>Password</span>
                    <span style={{ background: primary, color: 'white' }}>
                      Sign in
                    </span>
                  </>
                )}
              </div>
            </div>
          </section>
          <section>
            <h3>School sign-in link</h3>
            <p>
              Share this link with staff and families. It uses the last saved
              design.
            </p>
            <a href={url} target="_blank" rel="noreferrer">
              {url}
            </a>
            <button
              type="button"
              onClick={async (e) => {
                const btn = e.currentTarget;
                try {
                  await navigator.clipboard.writeText(url);
                  btn.textContent = 'Copied';
                } catch {
                  fail('Select the link and copy it manually.');
                }
              }}
            >
              Copy link
            </button>
          </section>
        </div>
      </div>
    </form>
  );
}
