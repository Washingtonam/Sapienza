import { Communications } from './Communications';
import { highlightNotice } from './api';
import { NoticeBadges } from './NoticeBadges';
import { NoticeFiles, encodeFiles } from './NoticeFiles';
import { NoticeClasses } from './NoticeClasses';
import { NoticeEngagement } from './NoticeEngagement';
import {Link} from 'react-router-dom';
import { useEffect, useState } from 'react';
import { managedMedia, managedNotices, managedPages, publicMedia, saveManagedMedia, saveManagedPage, saveNotice, saveSchoolSettings, themePresets, uploadImageToCloudinary, type ManagedMedia, type ManagedPage, type NoticeRecord, type SchoolLogo, type SchoolSettings, type SessionUser } from './api';
import './content-management.css';

const anthemSections = [
  ['national-anthem', 'National Anthem'],
  ['national-pledge', 'National Pledge'],
  ['school-anthem', 'School Anthem'],
  ['papal-anthem', 'Papal Anthem'],
  ['edo-anthem', 'Edo State Anthem']
];

type EditorSection = ManagedPage['sections'][number];
type SectionImageDraft = { source: 'library' | 'url' | 'upload'; url: string; file?: File };
type NoticeDraft = {
  pinned?: boolean;
  urgent?: boolean;
  requireAcknowledgement?: boolean;
  existing?: NoticeRecord['files'];
  pending?: File[];
  title: string;
  body: string;
  category: string;
  audience: NoticeRecord['audience'];
  classIds?: string[];
  classTarget?: NoticeRecord['classTarget'];
  publishAt: string;
  expiresAt: string;
  intent: 'draft' | 'now' | 'schedule';
  id?: string;
  updatedAt?: string;
};

function blankPage(): Omit<ManagedPage, '_id'> {
  return { slug: '', title: '', status: 'draft', sections: [] };
}

// Nigerian WAT is UTC+1 throughout the year, independent of the editor's device.
function watInput(value: string) {
  return new Date(Date.parse(value) + 3600000).toISOString().slice(0, 16);
}
function watLabel(value: string) {
  return new Date(value).toLocaleString('en-GB', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' }) + ' WAT';
}
function noticeState(item: NoticeRecord, now: number) {
  if (item.status === 'draft') return 'Draft';
  if (item.status === 'archived') return 'Archived';
  if (Date.parse(item.publishAt) > now) return 'Scheduled';
  return item.expiresAt && Date.parse(item.expiresAt) <= now ? 'Expired' : 'Live';
}

function blankNotice(): NoticeDraft {
  return {
    title: '',
    body: '',
    category: 'General',
    audience: 'public',
    publishAt: '',
    expiresAt: '',
    intent: 'draft'
  };
}

export function ContentManagement({ user, settings, onSettingsChange, schoolLogo, onLogoChange }: { user: SessionUser; settings: SchoolSettings; onSettingsChange: (settings: SchoolSettings) => void; schoolLogo: SchoolLogo | null; onLogoChange: (logo: SchoolLogo | null) => void }) {
  const permissions = new Set(user.roles?.flatMap((role) => role.permissions) ?? []);
  const schoolAdmin=user.roles?.some(r=>['admin','super_admin'].includes(r.name));
  const canManageContent = permissions.has('content:manage');
  const canManageMedia = permissions.has('media:manage');
  const [tab, setTab] = useState<'pages' | 'notices' | 'media' | 'communications'>(canManageContent ? (!user.officeMode && window.location.hash === '#communications' ? 'communications' : window.location.hash === '#notices' ? 'notices' : 'pages') : 'media');
  const [pages, setPages] = useState<ManagedPage[]>([]);
  const [notices, setNotices] = useState<NoticeRecord[]>([]);
  const [mediaAssets, setMediaAssets] = useState<ManagedMedia[]>([]);
  const [sectionMedia, setSectionMedia] = useState<Array<{ key: string; url: string; altText: string }>>([]);
  const [sectionImageDrafts, setSectionImageDrafts] = useState<Record<string, SectionImageDraft>>({});
  const [page, setPage] = useState<Omit<ManagedPage, '_id'>>(blankPage());
  const [media, setMedia] = useState({ key: '', url: '', altText: '', section: '' });
  const [mediaSource, setMediaSource] = useState<'url' | 'upload'>('url');
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoAltText, setLogoAltText] = useState(schoolLogo?.altText ?? `${settings.schoolName} logo`);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [brandingSaving, setBrandingSaving] = useState(false);
  const [branding, setBranding] = useState<Pick<SchoolSettings, 'themePreset' | 'schoolName' | 'tagline'>>({
    themePreset: settings.themePreset,
    schoolName: settings.schoolName,
    tagline: settings.tagline
  });
  const [brandingDirty, setBrandingDirty] = useState(false);
  const [clock, setClock] = useState(Date.now);
  useEffect(() => {
    if (tab !== 'notices') return;
    setClock(Date.now());
    const timer = window.setInterval(() => setClock(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, [tab]);
  function editNotice(item: NoticeRecord) {
    setError('');
    setMessage('');
    setNoticeDraft({
      id: item._id, pinned:!!item.pinned, urgent:!!item.urgent, requireAcknowledgement:!!item.requireAcknowledgement, existing:item.files, updatedAt: item.updatedAt, title: item.title, category: item.category,
      body: item.body, audience: item.audience, classIds:item.classIds, classTarget:item.classTarget, intent: item.status === 'draft' ? 'draft' : 'schedule',
      publishAt: item.status === 'draft' ? '' : watInput(item.publishAt),
      expiresAt: item.expiresAt ? watInput(item.expiresAt) : ''
    });
    document.querySelector('.notice-editor')?.scrollIntoView({ block: 'center' });
  }
  const [noticeDraft, setNoticeDraft] = useState<NoticeDraft>(blankNotice());
  const [brandingMessage, setBrandingMessage] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  async function refresh() {
    setLoading(true);
    setError('');
    const results = await Promise.allSettled([
      ...(canManageContent ? [managedPages(), managedNotices()] : []),
      ...(canManageMedia ? [managedMedia()] : [])
    ]);
    let resultIndex = 0;
    if (canManageContent) {
      const pagesResult = results[resultIndex++];
      if (pagesResult.status === 'fulfilled') {
        if ('pages' in pagesResult.value) setPages(pagesResult.value.pages);
      } else setError(pagesResult.reason instanceof Error ? pagesResult.reason.message : 'Unable to load pages');
      const noticesResult = results[resultIndex++];
      if (noticesResult.status === 'fulfilled') {
        if ('notices' in noticesResult.value) setNotices(noticesResult.value.notices);
      } else setError(noticesResult.reason instanceof Error ? noticesResult.reason.message : 'Unable to load notices');
    }
    if (canManageMedia) {
      const result = results[resultIndex];
      if (result.status === 'fulfilled') {
        if ('media' in result.value) setMediaAssets(result.value.media.filter((asset) => asset.isActive));
      } else setError(result.reason instanceof Error ? result.reason.message : 'Unable to load media');
    }
    setLoading(false);
  }

  useEffect(() => {
    void refresh();
    if (canManageContent) {
      void publicMedia().then((result) => setSectionMedia(result.media)).catch(() => undefined);
    }
  }, [canManageContent]);

  useEffect(() => {
    if (brandingDirty) return;
    setBranding({
      themePreset: settings.themePreset,
      schoolName: settings.schoolName,
      tagline: settings.tagline
    });
  }, [brandingDirty, settings.themePreset, settings.schoolName, settings.tagline]);

  useEffect(() => {
    setLogoAltText(schoolLogo?.altText ?? `${settings.schoolName} logo`);
  }, [schoolLogo, settings.schoolName]);

  async function submitBranding(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBrandingSaving(true);
    setError('');
    setBrandingMessage('');
    try {
      const payload = {
        ...branding,
        palette: themePresets[branding.themePreset].palette
      };
      const result = await saveSchoolSettings(payload);
      onSettingsChange(result.settings);
      setBranding({
        themePreset: result.settings.themePreset,
        schoolName: result.settings.schoolName,
        tagline: result.settings.tagline
      });
      setBrandingDirty(false);
      setBrandingMessage('Branding saved. The public site theme has been updated.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save school branding');
    } finally {
      setBrandingSaving(false);
    }
  }

  function previewTheme(themePreset: SchoolSettings['themePreset']) {
    const nextBranding = { ...branding, themePreset };
    setBrandingDirty(true);
    setBranding(nextBranding);
    onSettingsChange({ ...settings, ...nextBranding, palette: themePresets[themePreset].palette });
    setBrandingMessage('');
  }

  async function toggleHighlight(item: NoticeRecord, field: 'urgent' | 'pinned') {
    setError('');
    setMessage('');
    setSaving(true);
    try {
      const { notice } = await highlightNotice(item._id, field, !item[field]);
      setNotices(current => current.map(n => n._id === item._id ? notice : n));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to update notice');
    } finally {
      setSaving(false);
    }
  }

  async function submitNotice(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const { id, existing, pending, publishAt, expiresAt, ...fields } = noticeDraft;
      if (fields.audience === 'classes' && !fields.classIds?.length) throw new Error('Choose at least one class.');
      const result = await saveNotice({
        uploads: pending ? await encodeFiles(pending) : undefined,
        ...fields,
        publishAt: fields.intent === 'schedule' ? new Date(publishAt + '+01:00').toISOString() : new Date().toISOString(),
        expiresAt: expiresAt ? new Date(expiresAt + '+01:00').toISOString() : undefined
      }, id);
      setClock(Date.now());
      setNotices((current) => [result.notice, ...current.filter((notice) => notice._id !== result.notice._id)].sort((left, right) => new Date(right.publishAt).getTime() - new Date(left.publishAt).getTime()));
      setNoticeDraft(blankNotice());
      setMessage(fields.intent === 'schedule' ? 'Scheduled for ' + watLabel(result.notice.publishAt) + ' · ' + result.notice.audience
        : fields.intent === 'draft' ? 'Draft saved. This announcement is private.' : 'Published · ' + result.notice.audience);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save notice');
    } finally {
      setSaving(false);
    }
  }

  function selectPage(selected: ManagedPage) {
    setPage({ slug: selected.slug, title: selected.title, status: selected.status, sections: selected.sections.map((section) => ({ ...section })) });
    setSectionImageDrafts({});
    setMessage('');
  }

  function startAnthemPage() {
    setPage({
      slug: 'school-anthems',
      title: 'Anthems and Pledge',
      status: 'draft',
      sections: anthemSections.map(([key, heading], order) => ({ key, heading, body: '', order }))
    });
    setSectionImageDrafts({});
    setTab('pages');
    setMessage('');
  }

  function startPtaPage() {
    setPage({
      slug: 'pta-felicitation',
      title: 'PTA Felicitation',
      status: 'draft',
      sections: [{ key: 'pta-felicitation', heading: 'PTA Felicitation', body: '', mediaKey: 'pta.felicitation', order: 0 }]
    });
    setSectionImageDrafts({});
    setTab('pages');
    setMessage('');
  }

  function updateSection(index: number, changes: Partial<EditorSection>) {
    const oldKey = page.sections[index]?.key;
    setPage((current) => ({
      ...current,
      sections: current.sections.map((section, sectionIndex) => sectionIndex === index ? { ...section, ...changes } : section)
    }));
    if (changes.key && oldKey && oldKey !== changes.key) {
      setSectionImageDrafts((current) => {
        if (!current[oldKey]) return current;
        const next = { ...current, [changes.key!]: current[oldKey] };
        delete next[oldKey];
        return next;
      });
    }
  }

  function updateSectionImage(sectionKey: string, changes: Partial<SectionImageDraft>) {
    setSectionImageDrafts((current) => {
      const existing = current[sectionKey] ?? { source: 'library' as const, url: '' };
      return { ...current, [sectionKey]: { ...existing, ...changes } };
    });
  }

  async function submitPage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const slug = page.slug.trim().toLowerCase();
      const sections = await Promise.all(page.sections.map(async (section, order) => {
        const draft = sectionImageDrafts[section.key];
        if (!draft || draft.source === 'library') return { ...section, order };
        if (!canManageMedia) throw new Error('You need image-management permission to add a new section image');
        const key = `${slug}.${section.key}`.toLowerCase().replace(/[^a-z0-9.-]+/g, '-').replace(/^-+|-+$/g, '');
        let image: { url: string; publicId?: string; storageProvider: string };
        if (draft.source === 'url') {
          let parsedUrl: URL;
          try { parsedUrl = new URL(draft.url.trim()); } catch { throw new Error(`Enter a valid image URL for section "${section.heading || section.key}"`); }
          if (!['http:', 'https:'].includes(parsedUrl.protocol)) throw new Error('Image URLs must use HTTP or HTTPS');
          image = { url: parsedUrl.href, storageProvider: 'external-url' };
        } else {
          if (!draft.file) throw new Error(`Choose an image file for section "${section.heading || section.key}"`);
          if (!draft.file.type.startsWith('image/')) throw new Error('Choose a valid image file');
          if (draft.file.size > 10 * 1024 * 1024) throw new Error('Image must be 10 MB or smaller');
          image = { ...await uploadImageToCloudinary(draft.file), storageProvider: 'cloudinary' };
        }
        await saveManagedMedia({ key, ...image, altText: section.heading?.trim() || page.title.trim() || 'School image', section: section.heading });
        return { ...section, mediaKey: key, order };
      }));
      const result = await saveManagedPage({ ...page, slug, sections });
      setPages((current) => [...current.filter((item) => item.slug !== result.page.slug), result.page].sort((left, right) => left.title.localeCompare(right.title)));
      setPage({ slug: result.page.slug, title: result.page.title, status: result.page.status, sections: result.page.sections });
      setSectionImageDrafts({});
      const refreshedMedia = await publicMedia();
      setSectionMedia(refreshedMedia.media);
      setMessage('Page saved.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save page');
    } finally {
      setSaving(false);
    }
  }

  async function submitMedia(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      let image = { url: media.url.trim(), publicId: undefined as string | undefined, storageProvider: 'external-url' };
      if (mediaSource === 'upload') {
        if (!imageFile) throw new Error('Choose an image file to upload');
        if (!imageFile.type.startsWith('image/')) throw new Error('Choose a valid image file');
        if (imageFile.size > 10 * 1024 * 1024) throw new Error('Image must be 10 MB or smaller');
        const uploaded = await uploadImageToCloudinary(imageFile);
        image = { ...uploaded, storageProvider: 'cloudinary' };
      }
      const generatedKey = (media.section.trim() || media.altText.trim() || 'school-image').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      await saveManagedMedia({ ...media, ...image, key: media.key.trim() || generatedKey });
      const result = await managedMedia();
      setMediaAssets(result.media.filter((asset) => asset.isActive));
      const publicResult = await publicMedia();
      setSectionMedia(publicResult.media);
      setImageFile(null);
      setMessage('Image reference saved as a new version.');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Unable to save image reference');
    } finally {
      setSaving(false);
    }
  }

  async function submitLogo(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      if (!logoFile) throw new Error('Choose the school logo file first');
      if (!logoFile.type.startsWith('image/')) throw new Error('Choose a valid image file');
      if (logoFile.size > 10 * 1024 * 1024) throw new Error('Image must be 10 MB or smaller');
      const uploaded = await uploadImageToCloudinary(logoFile);
      const result = await saveManagedMedia({
        key: 'school.logo',
        url: uploaded.url,
        publicId: uploaded.publicId,
        storageProvider: 'cloudinary',
        altText: logoAltText.trim() || `${settings.schoolName} logo`,
        section: 'school branding'
      });
      const nextLogo = { url: result.media.url, altText: result.media.altText };
      onLogoChange(nextLogo);
      setLogoAltText(nextLogo.altText);
      setLogoFile(null);
      const [activeMedia, publicAssets] = await Promise.all([managedMedia(), publicMedia()]);
      setMediaAssets(activeMedia.media.filter((asset) => asset.isActive));
      setSectionMedia(publicAssets.media);
      setMessage('School logo uploaded and published.');
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Unable to upload school logo');
    } finally {
      setSaving(false);
    }
  }

  return <section className="content-manager">
    <div className="content-manager-heading">
      <div><small>SCHOOL WEBSITE</small><h2>Content &amp; media</h2><p>Update public information and image references without changing application code.</p></div>
      <div className="content-manager-tabs" role="tablist" aria-label="Content management area">
        {canManageContent && <button type="button" role="tab" aria-selected={tab === 'pages'} onClick={() => setTab('pages')}>Pages</button>}
        {canManageContent && <button type="button" role="tab" aria-selected={tab === 'notices'} onClick={() => setTab('notices')}>Notices</button>}
        {canManageContent && !user.officeMode && <button type="button" role="tab" aria-selected={tab==='communications'} onClick={()=>setTab('communications')}>Communications</button>}
        {canManageMedia && <button type="button" role="tab"  aria-selected={tab === 'media'} onClick={() => setTab('media')}>Images</button>}
      </div>
    </div>

    {error && <p className="content-manager-message error" role="alert">{error}</p>}
    {message && <p className="content-manager-message success" role="status">{message}</p>}
    {user.officeMode && <p className="content-manager-message" role="status">Office preview is read-only. Switch to My access to change school branding.</p>}
    {!user.officeMode && !canManageContent && <p className="content-manager-message" role="status">School branding changes require the content management permission. Your current access is limited to media management.</p>}
    {schoolAdmin && canManageContent && !user.officeMode && <Link to="/admin/branding">Edit school branding →</Link>}
    {!schoolAdmin && canManageContent && <form className="branding-editor"  onSubmit={submitBranding}>
      <div className="branding-header"><div><small>BRANDING</small><h3>School theme</h3></div><button className="save-content" type="submit" disabled={brandingSaving}>{brandingSaving ? 'Saving...' : 'Save theme'}</button></div>
      <div className="editor-fields">
        <label>School name<input value={branding.schoolName} onChange={(event) => { setBrandingDirty(true); setBranding((current) => ({ ...current, schoolName: event.target.value })); }} required /></label>
        <label>Tagline<input value={branding.tagline} onChange={(event) => { setBrandingDirty(true); setBranding((current) => ({ ...current, tagline: event.target.value })); }} required /></label>
      </div>
      <div className="theme-preset-list" role="group" aria-label="Theme presets">
        {Object.entries(themePresets).map(([key, preset]) => <button key={key} type="button" aria-pressed={branding.themePreset === key} className={`theme-preset${branding.themePreset === key ? ' active' : ''}`} onClick={() => previewTheme(key as SchoolSettings['themePreset'])}>
          <span className="theme-preset-swatch" style={{ background: `linear-gradient(90deg, ${preset.palette.primary} 0 35%, ${preset.palette.accent} 35% 60%, ${preset.palette.secondary} 60% 100%)` }} aria-hidden="true" />
          <span><strong>{preset.name}</strong><small>{preset.palette.primary}</small></span>
        </button>)}
      </div>
      {brandingMessage && <p className="content-manager-message success" role="status">{brandingMessage}</p>}
    </form>}
    {!schoolAdmin && canManageMedia && <form className="school-logo-editor" onSubmit={submitLogo}>
      <div className="school-logo-heading"><div><small>SCHOOL IDENTITY</small><h3>School logo</h3><p>Upload once to update the public header and portal sidebars.</p></div>{schoolLogo && <img className="school-logo-preview" src={schoolLogo.url} alt={schoolLogo.altText} />}</div>
      <div className="school-logo-fields">
        <label>Choose logo<input type="file" accept="image/*" onChange={(event) => setLogoFile(event.target.files?.[0] ?? null)} required /><small>PNG, JPEG, WebP, or SVG. Maximum 10 MB.</small></label>
        <label>Alternative text<input value={logoAltText} onChange={(event) => setLogoAltText(event.target.value)} required /></label>
      </div>
      <button className="save-content" type="submit" disabled={saving || !logoFile}>{saving ? 'Uploading...' : schoolLogo ? 'Replace school logo' : 'Upload school logo'}</button>
    </form>}
    {loading ? <p className="muted">Loading editable content...</p> : tab==='communications' && canManageContent && !user.officeMode ? <Communications canReport={permissions.has('users:read')} /> : tab === 'pages' && canManageContent ? <div className="content-manager-layout">
      <aside className="managed-list" aria-label="Saved pages">
        <div className="managed-list-title"><strong>Pages</strong><button type="button" onClick={() => { setPage(blankPage()); setMessage(''); }}>New page</button></div>
        <button className="template-action" type="button" onClick={startAnthemPage}>Start anthem page</button>
        <button className="template-action" type="button" onClick={startPtaPage}>Start PTA felicitation page</button>
        {pages.map((item) => <button className={`managed-list-item${item.slug === page.slug ? ' selected' : ''}`} type="button" key={item._id} onClick={() => selectPage(item)}><strong>{item.title}</strong><span>/{item.slug} · {item.status}</span></button>)}
        {!pages.length && <p className="muted">No pages have been saved yet.</p>}
      </aside>

      <form className="content-editor" onSubmit={submitPage}>
        <div className="editor-fields">
          <label>Page title<input value={page.title} onChange={(event) => setPage((current) => ({ ...current, title: event.target.value }))} required /></label>
          <label>Page address<input value={page.slug} onChange={(event) => setPage((current) => ({ ...current, slug: event.target.value.replace(/\s+/g, '-').toLowerCase() }))} pattern="[a-z0-9-]+" required /></label>
          <label>Visibility<select value={page.status} onChange={(event) => setPage((current) => ({ ...current, status: event.target.value as ManagedPage['status'] }))}><option value="draft">Draft</option><option value="published">Published</option></select></label>
        </div>
        <div className="editor-section-heading"><div><small>PAGE CONTENT</small><h3>Text and image sections</h3></div><button type="button" onClick={() => setPage((current) => ({ ...current, sections: [...current.sections, { key: `section-${current.sections.length + 1}`, heading: '', body: '', order: current.sections.length }] }))}>Add section</button></div>
        {page.sections.map((section, index) => <fieldset className="editable-section" key={`${index}-${section.key}`}>
          <legend>Section {index + 1}</legend>
          <button className="remove-section" type="button" aria-label={`Remove section ${index + 1}`} onClick={() => { setSectionImageDrafts((current) => { const next = { ...current }; delete next[section.key]; return next; }); setPage((current) => ({ ...current, sections: current.sections.filter((_, sectionIndex) => sectionIndex !== index) })); }}>Remove</button>
          <div className="editor-fields">
            <label>Section key<input value={section.key} onChange={(event) => updateSection(index, { key: event.target.value })} required /></label>
            <label>Heading<input value={section.heading ?? ''} onChange={(event) => updateSection(index, { heading: event.target.value })} /></label>
            <label className="wide-field">Text<textarea rows={5} value={section.body ?? ''} onChange={(event) => updateSection(index, { body: event.target.value })} /></label>
            <div className="section-image-field wide-field">
              <span>Section image</span>
              <div className="section-image-sources" role="group" aria-label={`Image source for section ${index + 1}`}>
                <button type="button" aria-pressed={(sectionImageDrafts[section.key]?.source ?? 'library') === 'library'} onClick={() => updateSectionImage(section.key, { source: 'library' })}>Image library</button>
                {canManageMedia && <><button type="button" aria-pressed={sectionImageDrafts[section.key]?.source === 'url'} onClick={() => updateSectionImage(section.key, { source: 'url' })}>Paste URL</button><button type="button" aria-pressed={sectionImageDrafts[section.key]?.source === 'upload'} onClick={() => updateSectionImage(section.key, { source: 'upload' })}>Upload file</button></>}
              </div>
              {(sectionImageDrafts[section.key]?.source ?? 'library') === 'library' && <select value={section.mediaKey ?? ''} onChange={(event) => updateSection(index, { mediaKey: event.target.value || undefined })}><option value="">No image</option>{section.mediaKey && !sectionMedia.some((asset) => asset.key === section.mediaKey) && <option value={section.mediaKey}>Unavailable image ({section.mediaKey})</option>}{sectionMedia.map((asset) => <option value={asset.key} key={asset.key}>{asset.key} · {asset.altText}</option>)}</select>}
              {sectionImageDrafts[section.key]?.source === 'url' && <label>Direct image URL<input type="url" value={sectionImageDrafts[section.key]?.url ?? ''} onChange={(event) => updateSectionImage(section.key, { url: event.target.value })} placeholder="https://.../photo.jpg" /><small>Social media post or profile links often are not direct image URLs. Use a public image link or upload the image.</small></label>}
              {sectionImageDrafts[section.key]?.source === 'upload' && <label>Choose image<input type="file" accept="image/*" onChange={(event) => updateSectionImage(section.key, { file: event.target.files?.[0] })} /><small>Up to 10 MB. Files upload to Cloudinary when you save the page.</small></label>}
            </div>
            {sectionMedia.find((asset) => asset.key === section.mediaKey) && <img className="section-image-preview" src={sectionMedia.find((asset) => asset.key === section.mediaKey)?.url} alt="" />}
          </div>
        </fieldset>)}
        {!page.sections.length && <p className="muted">Add a section for each piece of information. Text and image keys stay editable.</p>}
        <button className="save-content" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save page'}</button>
      </form>
    </div> : tab === 'notices' && canManageContent ? <div className="content-manager-layout notice-layout">
      <form className="content-editor notice-editor" onSubmit={submitNotice}>
        <div><small>NOTICE BOARD</small><h3>{noticeDraft.id ? 'Edit announcement' : 'Create a school announcement'}</h3><p>All times use Nigerian time (WAT). Scheduled notices appear automatically for the selected audience. Save a scheduled notice as a draft to cancel publication.</p></div>
        <div className="editor-fields">
          <label>Notice title<input value={noticeDraft.title} onChange={(event) => setNoticeDraft((current) => ({ ...current, title: event.target.value }))} required /></label>
          <label>Category<input value={noticeDraft.category} onChange={(event) => setNoticeDraft((current) => ({ ...current, category: event.target.value }))} required /></label>
          <label>Audience<select value={noticeDraft.audience} onChange={(event) => setNoticeDraft((current) => ({ ...current, audience: event.target.value as NoticeRecord['audience'], classTarget:event.target.value==='classes'?'both':undefined, classIds:[] }))}><option value="public">Public</option><option value="classes">Selected classes</option><option value="students">All students</option><option value="parents">All parents</option><option value="staff">Staff</option><option value="alumni">Alumni</option></select></label>
          {noticeDraft.audience === 'classes' && <>
            <label>Recipients<select value={noticeDraft.classTarget} onChange={e=>setNoticeDraft({...noticeDraft,classTarget:e.target.value as NoticeRecord['classTarget']})}>
              <option value="both">Students and parents</option><option value="students">Students only</option><option value="parents">Parents only</option>
            </select></label>
            <NoticeClasses ids={noticeDraft.classIds ?? []} change={classIds=>setNoticeDraft({...noticeDraft,classIds})}/>
          </>}
          <label>Publication<select value={noticeDraft.intent} onChange={(event) => setNoticeDraft({ ...noticeDraft, intent: event.target.value as NoticeDraft['intent'] })}>
            <option value="draft">Save as draft</option><option value="now">Publish now</option><option value="schedule">Schedule for later</option>
          </select></label>
          {noticeDraft.intent === 'schedule' && <label>Publish at (WAT)<input type="datetime-local" value={noticeDraft.publishAt} onChange={(event) => setNoticeDraft({ ...noticeDraft, publishAt: event.target.value })} required /></label>}
          <label>Expires at (WAT, optional)<input type="datetime-local" value={noticeDraft.expiresAt} onChange={(event) => setNoticeDraft((current) => ({ ...current, expiresAt: event.target.value }))} /></label>
          <fieldset className="wide-field notice-options">
            <legend>Visibility</legend>
            <label><input type="checkbox" checked={!!noticeDraft.urgent} onChange={e=>setNoticeDraft({...noticeDraft,urgent:e.target.checked})}/>Mark as urgent</label>
            <label><input type="checkbox" checked={!!noticeDraft.pinned} onChange={e=>setNoticeDraft({...noticeDraft,pinned:e.target.checked})}/>Pin to the top</label>
            <label><input type="checkbox" checked={!!noticeDraft.requireAcknowledgement} onChange={e=>setNoticeDraft({...noticeDraft,requireAcknowledgement:e.target.checked})}/>Request acknowledgement</label>
            {noticeDraft.requireAcknowledgement && <small>Recipients confirm receipt in their signed-in inbox. Marking a notice as read leaves confirmation pending.</small>}
            <small>Pinned notices appear first for the selected audience until unpinned or expired.</small>
          </fieldset>
          <div className="wide-field notice-upload">
            <label>Attachments (optional)
              <input type="file" multiple disabled={saving} accept=".pdf,.jpg,.jpeg,.png,.txt" onChange={event=>{
                const files=Array.from(event.target.files ?? []);
                event.target.value='';
                if(!files.length)return;
                if(files.length>3 || files.some(f=>!f.size || f.name.length>150 || !/\.(pdf|png|jpe?g|txt)$/i.test(f.name)) || files.reduce((n,f)=>n+f.size,0)>3*1024*1024){
                  setError('Choose up to 3 non-empty PDF, JPEG, PNG or TXT files totalling 3 MB or less.');return;
                }
                setError('');
                setNoticeDraft({...noticeDraft,pending:files});
              }}/>
            </label>
            <small>PDF, JPEG, PNG or TXT · Up to 3 files, 3 MB total. A new selection replaces all attachments.</small>
            {(noticeDraft.pending ?? noticeDraft.existing ?? []).map((file,i)=><div key={i}>{file.name} · {Math.ceil(file.size/1024)} KB</div>)}
            {!!(noticeDraft.pending ?? noticeDraft.existing)?.length && <button type="button" disabled={saving} onClick={()=>setNoticeDraft({...noticeDraft,pending:[]})}>Remove all files</button>}
            {noticeDraft.pending && <button type="button" disabled={saving} onClick={()=>setNoticeDraft({...noticeDraft,pending:undefined})}>Undo file changes</button>}
          </div>
          <label className="wide-field">Message<textarea rows={6} value={noticeDraft.body} onChange={(event) => setNoticeDraft((current) => ({ ...current, body: event.target.value }))} required /></label>
        </div>
        <button className="save-content" type="submit" disabled={saving}>{saving ? 'Saving…' : noticeDraft.intent === 'draft' ? 'Save draft' : noticeDraft.intent === 'now' ? 'Publish now' : 'Schedule announcement'}</button>
      </form>
      <section className="managed-list notice-list" aria-label="Saved notices">
        <div className="managed-list-title"><strong>Saved notices</strong><button type="button" disabled={saving} onClick={() => setNoticeDraft(blankNotice())}>New notice</button></div>
        {notices.length ? notices.map((notice) => {
          const state = noticeState(notice, clock);
          return <article key={notice._id} className="notice-item">
            <NoticeBadges item={notice}/>
            {notice.requireAcknowledgement && <small>Acknowledgement requested</small>}
            <strong>{notice.title}</strong><span>{notice.category} · {notice.audience==='classes' ? (notice.classTarget==='both'?'Students and parents':notice.classTarget) + ' · ' + notice.classNames?.join(', ') : notice.audience}</span>
            <small>{state}{state !== 'Draft' && ' · ' + watLabel(notice.publishAt)}</small>
            <NoticeFiles files={notice.files} id={notice._id} scope="manage"/>
            {notice.expiresAt && <small>Expires {watLabel(notice.expiresAt)}</small>}
            {state === 'Live' && <div className="notice-actions">
              <button type="button" disabled={saving} onClick={()=>toggleHighlight(notice,'pinned')}>{notice.pinned?'Unpin':'Pin to top'}</button>
              <button type="button" disabled={saving} onClick={()=>toggleHighlight(notice,'urgent')}>{notice.urgent?'Clear urgency':'Mark urgent'}</button>
            </div>}
            {state === 'Live' && <NoticeEngagement notice={notice} canReport={permissions.has('users:read')} />}
            {(state === 'Draft' || state === 'Scheduled') && <button type="button" disabled={saving} onClick={() => editNotice(notice)}>{state === 'Draft' ? 'Edit draft' : 'Edit schedule'}</button>}
          </article>;
        }) : <p className="muted">No notices saved yet.</p>}
      </section>
    </div> : tab === 'media' && canManageMedia ? <div className="content-manager-layout media-layout">
      <form className="content-editor media-editor" onSubmit={submitMedia}>
        <div><small>IMAGE LIBRARY</small><h3>Add or replace a school image</h3><p>The image key is a reference name used by page sections. Add an image here, then choose it in the section image list.</p></div>
        <label>Library reference (optional)<input value={media.key} onChange={(event) => setMedia((current) => ({ ...current, key: event.target.value }))} placeholder="Generated from section or image description" /><small>Page sections will use this automatically when the image is added there.</small></label>
        <div className="media-source-switch" role="group" aria-label="Image source"><button type="button" aria-pressed={mediaSource === 'url'} onClick={() => setMediaSource('url')}>Paste image URL</button><button type="button" aria-pressed={mediaSource === 'upload'} onClick={() => setMediaSource('upload')}>Upload from device</button></div>
        {mediaSource === 'url' ? <label>Direct image URL<input type="url" value={media.url} onChange={(event) => setMedia((current) => ({ ...current, url: event.target.value }))} placeholder="https://.../photo.jpg" required /><small>Use a direct public image link. Social media post or profile links often do not load as images.</small></label> : <label>Choose image<input type="file" accept="image/*" onChange={(event) => setImageFile(event.target.files?.[0] ?? null)} required /><small>Images up to 10 MB. Uploads require Cloudinary credentials on the server.</small></label>}
        <label>Alternative text<input value={media.altText} onChange={(event) => setMedia((current) => ({ ...current, altText: event.target.value }))} required /></label>
        <label>Website section<input value={media.section} onChange={(event) => setMedia((current) => ({ ...current, section: event.target.value }))} placeholder="PTA felicitation" /></label>
        <button className="save-content" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save image reference'}</button>
      </form>
      <div className="managed-media-list"><small>ACTIVE IMAGE REFERENCES</small>{mediaAssets.map((asset) => <button className="managed-media-item" type="button" key={asset._id} onClick={() => setMedia({ key: asset.key, url: asset.url, altText: asset.altText, section: asset.section ?? '' })}><img src={asset.url} alt="" loading="lazy" /><span><strong>{asset.key}</strong><small>{asset.section || asset.altText} · v{asset.version}</small></span></button>)}{!mediaAssets.length && <p className="muted">No images have been registered yet.</p>}</div>
    </div> : <p className="muted">Your account does not have a content-management permission.</p>}
  </section>;
}