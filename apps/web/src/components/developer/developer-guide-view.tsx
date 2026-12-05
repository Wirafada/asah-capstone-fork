import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Info, TriangleAlert } from 'lucide-react';
import type { ProjectGuideDoc } from '@/api/developer';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export function DeveloperGuideView({ guide }: { guide: ProjectGuideDoc }) {
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  async function handleCopyCode(index: number, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      setCopiedIndex(index);
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedIndex(null);
        copyTimerRef.current = null;
      }, 1500);
    } catch {
      setCopiedIndex(null);
    }
  }

  return (
    <article className="grid min-w-0 gap-6">
      <header className="grid min-w-0 gap-2 border-b border-border pb-5">
        <p className="font-mono text-xs font-medium tracking-wider text-primary uppercase">
          Project Guide
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {guide.title}
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-pretty text-muted-foreground sm:text-base">
          {guide.summary}
        </p>
      </header>

      {guide.sections.map((section, index) => (
        <Card key={section.heading} className="min-w-0">
          <CardHeader className="min-w-0">
            <CardTitle className="text-balance">{section.heading}</CardTitle>
          </CardHeader>
          <CardContent className="grid min-w-0 gap-4">
            {section.paragraphs.map((paragraph, pIdx) => (
              <p
                key={`${index}-p-${pIdx}`}
                className="text-sm leading-relaxed text-pretty break-words text-foreground/90"
              >
                {paragraph}
              </p>
            ))}

            {section.bullets && section.bullets.length > 0 && (
              <ul className="grid min-w-0 list-disc gap-2 pl-5 text-sm leading-relaxed text-foreground/90">
                {section.bullets.map((bullet, bIdx) => (
                  <li
                    key={`${index}-b-${bIdx}`}
                    className="text-pretty break-words"
                  >
                    {bullet}
                  </li>
                ))}
              </ul>
            )}

            {section.table && (
              <div
                tabIndex={0}
                role="region"
                aria-label={section.heading}
                className="max-w-full min-w-0 overflow-x-auto rounded-[var(--radius-control)] border border-border"
              >
                <table className="w-full border-collapse text-left text-sm">
                  <caption className="sr-only">{section.heading}</caption>
                  <thead className="bg-muted text-xs font-semibold text-muted-foreground uppercase">
                    <tr>
                      {section.table.headers.map((header) => (
                        <th key={header} scope="col" className="px-3.5 py-2.5">
                          {header}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {section.table.rows.map((row, rowIndex) => (
                      <tr key={`${index}-r-${rowIndex}`} className="align-top">
                        {row.map((cell, cellIndex) => (
                          <td
                            key={`${index}-r-${rowIndex}-c-${cellIndex}`}
                            className={
                              cellIndex === 0
                                ? 'px-3.5 py-2.5 font-mono text-xs font-medium [overflow-wrap:anywhere] break-words text-foreground'
                                : 'px-3.5 py-2.5 [overflow-wrap:anywhere] break-words text-muted-foreground'
                            }
                          >
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {section.callout && (
              <Alert
                variant={
                  section.callout.tone === 'warning' ? 'warning' : 'info'
                }
                className="min-w-0"
              >
                {section.callout.tone === 'warning' ? (
                  <TriangleAlert
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                  />
                ) : (
                  <Info className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                )}
                <div className="grid min-w-0 gap-1">
                  <p className="font-semibold break-words">
                    {section.callout.title}
                  </p>
                  <p className="break-words">{section.callout.body}</p>
                </div>
              </Alert>
            )}

            {section.codeBlock && (
              <div className="min-w-0 overflow-hidden rounded-[var(--radius-control)] border border-border bg-muted/60">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3.5 py-2">
                  <span className="min-w-0 font-mono text-xs break-words text-muted-foreground">
                    {section.codeBlock.title ?? section.codeBlock.language}
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      handleCopyCode(index, section.codeBlock!.code)
                    }
                  >
                    {copiedIndex === index ? (
                      <>
                        <Check className="size-3.5" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </Button>
                </div>
                <pre className="max-w-full overflow-x-auto p-3.5 font-mono text-xs leading-relaxed [overflow-wrap:anywhere] break-words whitespace-pre-wrap">
                  <code>{section.codeBlock.code}</code>
                </pre>
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </article>
  );
}
