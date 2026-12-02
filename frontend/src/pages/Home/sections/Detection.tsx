import { Card } from '@/components/Card';
import { Tag } from '@/components/Tag';
import SectionHeading from '@/pages/Home/sections/SectionHeading';

/** 三层识别。第三层（跨访问的每日分析）还没做，标 SOON。 */
class DetectionLayers {
  static readonly LAYERS: ReadonlyArray<{ title: string; text: string; soon?: boolean }> = [
    {
      title: 'In the browser',
      text: 'Automation flags, leftover headless-browser globals, device and screen contradictions, honeypot links real readers never click.',
    },
    {
      title: 'At the edge',
      text: 'Datacenter networks, missing browser fetch headers, protocol details — read on Cloudflare’s network, where the client can’t fake them.',
    },
    {
      title: 'Across all visits',
      text: 'A daily pass looks for clusters and sudden spikes from one network or source, and re-scores the visits it finds.',
      soon: true,
    },
  ];
}

const Detection = () => (
  <section id="detection" className="mx-auto flex max-w-[1200px] flex-col gap-8 px-6 py-16">
    <SectionHeading
      kicker="Detection"
      title="Three layers, one score"
      lead="Some bots give themselves away on a single request. Others only show up when you look at thousands of visits together."
    />
    <div className="grid grid-cols-[repeat(auto-fit,minmax(260px,1fr))] gap-5">
      {DetectionLayers.LAYERS.map((layer) => (
        <Card key={layer.title} className="flex flex-col gap-2.5 p-6">
          <div className="flex items-center justify-between gap-2">
            <h3 className="m-0 font-display text-xl font-bold text-ink">{layer.title}</h3>
            {layer.soon ? <Tag>Soon</Tag> : null}
          </div>
          <p className="m-0 text-sm leading-relaxed">{layer.text}</p>
        </Card>
      ))}
    </div>
  </section>
);

export default Detection;
