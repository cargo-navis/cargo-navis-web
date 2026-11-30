import dynamic from 'next/dynamic';

import { PageTitle } from '@/components/PageTitle';
import { PAGE_NOT_FOUND } from '@/components/shared/not-found-copy';

/**
 * The page's content only loads in the browser. pages/404 is static, so Next doesn't trace its node_modules, but Vercel
 * still renders it with a function (unknown URLs, /404): any package imported here on the server is missing there and
 * every bad URL turns into a 500 (seen with @base-ui/react/use-render). In the browser, the path also decides which
 * variant to show, so nothing useful was rendered on the server anyway. Keep this file free of UI imports.
 */
const NotFoundContent = dynamic(() => import('./NotFoundContent').then((module) => module.NotFoundContent), {
  ssr: false,
});

export function NotFoundPage() {
  return (
    <>
      <PageTitle title={PAGE_NOT_FOUND.crumb} />
      <NotFoundContent />
    </>
  );
}
