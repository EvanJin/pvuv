use anyhow::{Context, bail};
use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use rsa::pkcs1::DecodeRsaPrivateKey;
use rsa::pkcs1v15::{Signature, SigningKey, VerifyingKey};
use rsa::pkcs8::{DecodePrivateKey, DecodePublicKey};
use rsa::signature::{SignatureEncoding, Signer, Verifier};
use rsa::{PrivateKey, PublicKey};
use sha2::Sha256;

use crate::waffo::WaffoEnvironment;

/// 商户 API Key 的私钥：给每个动作请求签 RSA-SHA256（PKCS#1 v1.5）。
///
/// 解析照 SDK 的 `normalizePrivateKey`：环境变量里常见三种写法都认 —— 多行 PEM、把换行转义成 `\n` 的单行 PEM、
/// 去掉头尾的裸 Base64（按 PKCS#8 解）；头尾是 `RSA PRIVATE KEY` 的按 PKCS#1 解。
#[derive(Clone)]
pub struct WaffoSigningKey {
    key: SigningKey<Sha256>,
}

/// 不打印私钥：`AppConfig` 与服务都派生 `Debug`，一行 `?config` 就能把它带进日志。
impl std::fmt::Debug for WaffoSigningKey {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("WaffoSigningKey(..)")
    }
}

impl WaffoSigningKey {
    const PKCS1_LABEL: &'static str = "RSA PRIVATE KEY";

    /// 解析失败时只说格式不对，不回显内容。
    pub fn parse(raw: &str) -> anyhow::Result<Self> {
        let text = raw.replace("\\n", "\n").replace("\r\n", "\n");
        if text.trim().is_empty() {
            bail!("waffo private key is empty");
        }
        let der = PemBody::decode(&text).context("waffo private key is not valid PEM or base64")?;
        let key = if text.contains(Self::PKCS1_LABEL) {
            PrivateKey::from_pkcs1_der(&der).context("waffo private key is not a valid PKCS#1 RSA key")?
        } else {
            PrivateKey::from_pkcs8_der(&der).context("waffo private key is not a valid PKCS#8 RSA key")?
        };
        Ok(Self {
            key: SigningKey::new(key),
        })
    }

    /// 签名并转 Base64（`X-Signature` 头的值）。PKCS#1 v1.5 签名是确定性的，不需要随机数源。
    pub fn sign_base64(&self, message: &str) -> String {
        let signature: Signature = self.key.sign(message.as_bytes());
        STANDARD.encode(signature.to_bytes())
    }
}

/// Waffo 回调签名的公钥。两个环境各一把，**写死在代码里**（照 SDK 0.26 内置的值）：公钥不是密钥，
/// 放进环境变量只会多一个配错的机会；Waffo 换钥时 SDK 会发新版本，到时照着更新这里。
#[derive(Debug, Clone)]
pub struct WaffoWebhookKey {
    key: VerifyingKey<Sha256>,
}

impl WaffoWebhookKey {
    const TEST_PEM: &'static str = "-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAxnmRY6yMMA3lVqmAU6ZG
b1sjL/+r/z6E+ZjkXaDAKiqOhk9rpazni0bNsGXwmftTPk9jy2wn+j6JHODD/WH/
SCnSfvKkLIjy4Hk7BuCgB174C0ydan7J+KgXLkOwgCAxxB68t2tezldwo74ZpXgn
F49opzMvQ9prEwIAWOE+kV9iK6gx/AckSMtHIHpUesoPDkldpmFHlB2qpf1vsFTZ
5kD6DmGl+2GIVK01aChy2lk8pLv0yUMu18v44sLkO5M44TkGPJD9qG09wrvVG2wp
OTVCn1n5pP8P+HRLcgzbUB3OlZVfdFurn6EZwtyL4ZD9kdkQ4EZE/9inKcp3c1h4
xwIDAQAB
-----END PUBLIC KEY-----";

    const PROD_PEM: &'static str = "-----BEGIN PUBLIC KEY-----
MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAz+xApdTIb4ua+DgZKQ54
iBsD82ybyhGCLRETONW4Jgbb3A8DUM1LqBk6r/CmTOCHqLalTQHNigvP3R5zkDNX
iRJz6gA4MJ/+8K0+mnEE2RISQzN+Qu65TNd6svb+INm/kMaftY4uIXr6y6kchtTJ
dwnQhcKdAL2v7h7IFnkVelQsKxDdb2PqX8xX/qwd01iXvMcpCCaXovUwZsxH2QN5
ZKBTseJivbhUeyJCco4fdUyxOMHe2ybCVhyvim2uxAl1nkvL5L8RCWMCAV55LLo0
9OhmLahz/DYNu13YLVP6dvIT09ZFBYU6Owj1NxdinTynlJCFS9VYwBgmftosSE1U
dwIDAQAB
-----END PUBLIC KEY-----";

    /// 这个环境的回调公钥。**只用配置的那个环境的钥匙**，不像 SDK 缺省时两把都试：
    /// 测试环境的事件在正式服务上验签通过，就会被当成真钱处理。
    pub fn of(environment: WaffoEnvironment) -> anyhow::Result<Self> {
        let pem = match environment {
            WaffoEnvironment::Test => Self::TEST_PEM,
            WaffoEnvironment::Prod => Self::PROD_PEM,
        };
        let der = PemBody::decode(pem)?;
        let key = PublicKey::from_public_key_der(&der).context("parse built-in waffo webhook public key")?;
        Ok(Self {
            key: VerifyingKey::new(key),
        })
    }

    /// 验 Base64 签名；签名本身解不开也算不通过。
    pub fn verify_base64(&self, message: &str, signature_b64: &str) -> bool {
        let Ok(bytes) = STANDARD.decode(signature_b64.trim()) else {
            return false;
        };
        let Ok(signature) = Signature::try_from(bytes.as_slice()) else {
            return false;
        };
        self.key.verify(message.as_bytes(), &signature).is_ok()
    }
}

/// PEM 正文 → DER：去掉 `-----BEGIN/END …-----` 行与所有空白后按标准 Base64 解（没有头尾的裸 Base64 同样适用）。
struct PemBody;

impl PemBody {
    fn decode(text: &str) -> anyhow::Result<Vec<u8>> {
        let body: String = text
            .lines()
            .filter(|line| !line.trim_start().starts_with("-----"))
            .flat_map(|line| line.chars().filter(|c| !c.is_whitespace()))
            .collect();
        if body.is_empty() {
            bail!("PEM has no key data");
        }
        STANDARD.decode(body).context("decode PEM base64")
    }
}
