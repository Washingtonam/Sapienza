import './notice-badges.css';

export function NoticeBadges({ item }: { item: { pinned?: boolean; urgent?: boolean } }) {
  if (!item.pinned && !item.urgent) return null;
  return <div className="notice-badges">
    {item.urgent && <b>Urgent</b>}
    {item.pinned && <b className="notice-pin">Pinned</b>}
  </div>;
}
