/// 判断 ASN 是否属于数据中心/云厂商。真人极少从这些网络直接访问网页。
///
/// 目前是内置的主流云厂商清单，覆盖绝大多数廉价刷量来源；后续可改为从 config 或
/// 导入的 ASN 目录加载（参考实现 `shared/asn.ts`），接口保持不变。
#[derive(Debug, Clone)]
pub struct AsnClassifier {
    datacenter: &'static [u32],
}

impl AsnClassifier {
    /// 内置清单：AWS、Google Cloud、Azure、DigitalOcean、Hetzner、OVH、Linode、Vultr、
    /// 阿里云、腾讯云、Oracle Cloud。
    const BUILTIN_DATACENTER: &'static [u32] = &[
        16509, 14618, // AWS
        15169, 396982, // Google / GCP
        8075, // Microsoft Azure
        14061, // DigitalOcean
        24940, // Hetzner
        16276, // OVH
        63949, // Linode / Akamai
        20473, // Vultr / Choopa
        45102, 37963, // Alibaba Cloud
        132203, 45090, // Tencent Cloud
        31898, // Oracle Cloud
    ];

    /// ASN 未知时不判定为数据中心：缺失本身不是可疑信号。
    pub fn is_datacenter(&self, asn: Option<u32>) -> bool {
        asn.is_some_and(|asn| self.datacenter.contains(&asn))
    }
}

impl Default for AsnClassifier {
    fn default() -> Self {
        Self {
            datacenter: Self::BUILTIN_DATACENTER,
        }
    }
}
