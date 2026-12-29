import { useState } from 'react';
import { downloadNoticeFile, type NoticeFile } from './api';

export async function encodeFiles(files: File[]) {
  return Promise.all(
    files.map(
      (file) =>
        new Promise<{ name: string; data: string }>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            resolve({
              name: file.name,
              data: String(reader.result).split(',')[1],
            });
          reader.onerror = () =>
            reject(new Error('Could not read ' + file.name));
          reader.readAsDataURL(file);
        }),
    ),
  );
}

export function NoticeFiles({
  files,
  id,
  scope,
}: {
  files?: NoticeFile[];
  id: string;
  scope: 'manage' | 'public' | 'inbox';
}) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<number>();
  if (!files?.length) return null;
  async function download(file: NoticeFile, index: number) {
    setBusy(index);
    setError('');
    try {
      const blob = await downloadNoticeFile(scope, id, index);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch {
      setError('Download unavailable. Refresh the notice and try again.');
    } finally {
      setBusy(undefined);
    }
  }
  return (
    <div style={{ display: 'grid', gap: 6, minWidth: 0, marginBlock: 10 }}>
      {files.map((f, i) => (
        <button
          type="button"
          style={{
            whiteSpace: 'normal',
            overflowWrap: 'anywhere',
            minWidth: 0,
            textAlign: 'left',
          }}
          key={i}
          disabled={busy !== undefined}
          onClick={() => download(f, i)}
        >
          {busy === i
            ? 'Downloading…'
            : '↓ ' + f.name + ' · ' + Math.ceil(f.size / 1024) + ' KB'}
        </button>
      ))}
      {error && <small role="alert">{error}</small>}
    </div>
  );
}
