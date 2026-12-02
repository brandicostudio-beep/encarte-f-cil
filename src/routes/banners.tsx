import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { getClientSession } from '@/lib/auth-constants';
import { BannerWorkspace } from '@/components/banners/BannerWorkspace';
export const Route = createFileRoute('/banners')({
  validateSearch: (search: Record<string, unknown>) => ({ page: Math.max(1, Number(search['page']) || 1) }),
  head: () => ({ meta: [
    { title: 'Banners & Story Cescom | Encarte Fácil' },
    { name: 'description', content: 'Monte banners Home, Mobile e Story com produtos dos seus encartes, selos neon e exportação PNG.' },
    { property: 'og:title', content: 'Banners & Story Cescom | Encarte Fácil' },
    { property: 'og:description', content: 'Artes Cescom com fotos de produtos, placas editáveis e selos neon personalizados.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
  ] }), component: BannersPage,
});
function BannersPage() {
  const { page } = Route.useSearch();
  const navigate = useNavigate(); const [authed, setAuthed] = useState(false);
  useEffect(() => { if (!getClientSession()) { void navigate({ to: '/acesso', search: { redirect: '/banners' } as never }); return; } setAuthed(true); }, [navigate]);
  return authed ? <BannerWorkspace initialPage={page} /> : null;
}
