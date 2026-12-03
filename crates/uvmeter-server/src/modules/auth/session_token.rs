use rand::RngExt;
use sha2::{Digest, Sha256};

/// 会话令牌：32 字节随机数（十六进制给 cookie），库里只存 SHA-256。
///
/// 不加盐、不用慢哈希：令牌本身是 256 bit 随机数，不存在字典攻击，单次 SHA-256 足够且查库时能直接按哈希命中索引。
pub struct SessionToken;

impl SessionToken {
    const BYTES: usize = 32;

    /// 生成新令牌，返回 `(给 cookie 的明文, 存库的哈希)`。
    pub fn generate() -> (String, String) {
        let mut bytes = [0u8; Self::BYTES];
        rand::rng().fill(&mut bytes);
        let raw = hex::encode(bytes);
        let hash = Self::hash(&raw);
        (raw, hash)
    }

    pub fn hash(raw: &str) -> String {
        hex::encode(Sha256::digest(raw.as_bytes()))
    }
}
