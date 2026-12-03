import { type ErrorComponentProps, useRouter } from '@tanstack/react-router';
import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Logo } from '@/components/Logo';
import { ServerUnreachableError } from '@/stores/auth';

/**
 * 控制台进不去时的整页（控制台路由的 `errorComponent`）。
 *
 * 主要情况是确认身份时服务器没响应（设计稿 EDGE STATES › Server not answering）：不当成「没登录」——
 * 那样会把已登录的人送去登录页，再点登录也一样失败。这里说清是服务器的事、数据没事，给重试。
 * `errorComponent` 会接住控制台里任何没被页面自己处理的错误，所以别的错误换一句不提服务器的话，不误导。
 *
 * 重试 = `router.invalidate()`，重新跑控制台路由的 `beforeLoad`（`AuthStore.ensureResolved` 失败后不缓存，会再请求一次）。
 */
const ServerUnreachable = ({ error }: ErrorComponentProps) => {
  const router = useRouter();
  const unreachable = error instanceof ServerUnreachableError;
  return (
    <main data-screen-label="Server not answering" className="flex min-h-screen flex-col items-center justify-center gap-6 bg-dot-grid px-6">
      <Logo />
      <Card className="flex max-w-[440px] flex-col items-center gap-3.5 p-8 text-center">
        <h1 className="m-0 font-display text-xl font-bold text-ink">{unreachable ? 'Can’t reach the server' : 'Something went wrong'}</h1>
        <p className="m-0 text-sm leading-relaxed text-muted">
          {unreachable
            ? 'The console didn’t get an answer in time. Check your connection and try again.'
            : 'The console hit an unexpected error. Try again; if it keeps happening, reload the page.'}{' '}
          Your data is safe — collection keeps running.
        </p>
        <Button onClick={() => void router.invalidate()}>Try again</Button>
      </Card>
    </main>
  );
};

export default ServerUnreachable;
