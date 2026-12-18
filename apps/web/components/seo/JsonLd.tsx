import { serializeJsonLd, type JsonLdObject } from '../../lib/seo/structured-data';

export function JsonLd({
  data,
  id,
}: {
  data: JsonLdObject | readonly JsonLdObject[];
  id?: string;
}) {
  const entries = Array.isArray(data) ? data : [data];
  return (
    <>
      {entries.map((entry, index) => (
        <script
          key={id ? `${id}-${index}` : `jsonld-${index}`}
          id={id ? (entries.length === 1 ? id : `${id}-${index}`) : undefined}
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(entry) }}
        />
      ))}
    </>
  );
}
