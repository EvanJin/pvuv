//! uvmeter 的共享核心：边缘 Worker（wasm32）与源站（native）共用的线上格式与打分引擎。
//!
//! 约束：这里只放纯计算，不做任何 IO、不依赖异步运行时——边缘编译成 wasm，
//! 引入 tokio/sqlx/reqwest 会直接编不过。打分逻辑只此一份，边缘的 `/in`、`/v`
//! 与源站的会话/批量复审都从这里取，避免两套实现各自漂移。

pub mod classify;
pub mod page;
pub mod score;
pub mod wire;
