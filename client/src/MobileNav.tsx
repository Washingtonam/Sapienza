import { Link, useLocation } from 'react-router-dom';
import { mobileLinks } from './portalMenu';
import { Icon } from './AdminMenu';
import './mobile-nav.css';

export function MobileNav({
  groups,
  openMenu,
}: {
  groups: Parameters<typeof mobileLinks>[0];
  openMenu: () => void;
}) {
  const { pathname } = useLocation();
  const links = mobileLinks(groups);
  const path = pathname.replace(/\/+$/, '');
  const current = links.find(
    (item, i) =>
      item.path === path || (i > 0 && path.startsWith(item.path + '/')),
  );
  return (
    <nav className="mobile-dock" aria-label="Quick navigation">
      {links.map(({ path: to, label, icon }) => (
        <Link
          key={to}
          to={to}
          aria-current={current?.path === to ? 'page' : undefined}
          onClick={() => window.scrollTo(0, 0)}
        >
          <Icon name={icon} />
          {label}
        </Link>
      ))}
      <button
        type="button"
        aria-controls="portal-navigation"
        aria-expanded={false}
        data-active={!current}
        onClick={openMenu}
      >
        <Icon name="Mobile more" />
        More
      </button>
    </nav>
  );
}
