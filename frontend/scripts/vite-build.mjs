// 生产构建入口（`bun run build`）：等同 `vite build`，做完**主动退出**。
//
// 照 meme：TanStack Start 预渲染完公开页之后进程不退出（服务端渲染的流留着 MessagePort 句柄），CLI 会一直挂着。
// 构建本身已经全部写完，这里在 `buildApp` 返回后退出；构建失败照常以非 0 退出。
import { createBuilder } from 'vite';

try {
  const builder = await createBuilder({}, null);
  await builder.buildApp();
  process.exit(0);
} catch (error) {
  console.error(error);
  process.exit(1);
}
