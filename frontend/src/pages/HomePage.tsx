import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Plus } from "lucide-react";
import { AdSlot } from "../components/AdSlot";
import { UploadCard } from "../components/UploadCard";
import { saveToken, uploadTranscription } from "../lib/api";
import { rememberLocalMedia } from "../lib/localMedia";
import { publicConfig } from "../lib/publicConfig";

const steps = [
  { title: "Escolha o arquivo", text: "Arraste ou selecione um áudio ou vídeo e diga qual é o idioma." },
  {
    title: "Acompanhe a transcrição",
    text:
      publicConfig.transcriptionProvider !== "local"
        ? "O áudio é enviado ao Groq, um provedor externo, só para ser transcrito."
        : "O áudio é transcrito no nosso servidor com Whisper.",
  },
  {
    title: "Revise e leve o texto",
    text: "Ouça cada trecho para conferir e copie ou baixe no formato que preferir.",
  },
];
const formats = [
  ["TXT", "para ler, editar ou montar uma ata"],
  ["SRT e VTT", "para legendar vídeos"],
  ["JSON", "para usar em outros sistemas"],
];
const example = [
  ["02:04", "As contas foram aprovadas por unanimidade."],
  ["02:12", "O orçamento do próximo ano exige dois terços dos presentes."],
  ["02:21", "Como não temos quórum, a votação fica para a próxima assembleia."],
];
const faqs = [
  ["Quais formatos são suportados?", "MP3, WAV, M4A, AAC, OGG, FLAC, MP4, MOV, AVI, MKV e WEBM."],
  [
    "Meus arquivos ficam salvos?",
    `O arquivo bruto é apagado ao fim do processamento. Texto e metadados expiram em ${publicConfig.retentionHours} horas.`,
  ],
  [
    "Quanto tempo leva?",
    "Depende da duração e do servidor. Em CPU, um áudio longo pode levar tempo próximo ou superior à duração original.",
  ],
  [
    "A transcrição é perfeita?",
    "Não. Ruído, sotaques, sobreposição de vozes e termos técnicos podem causar erros. Sempre revise informações importantes.",
  ],
  ["Posso exportar?", "Sim. Baixe TXT, SRT, VTT ou JSON sem cadastro."],
  [
    "O áudio vai para terceiros?",
    publicConfig.transcriptionProvider !== "local"
      ? "Sim: para transcrever, o áudio é enviado ao Groq, um provedor externo nos Estados Unidos. O texto só vai ao Gemini se você pedir explicitamente uma melhoria por IA."
      : "Não para transcrever. Somente o texto é enviado ao Gemini se você pedir explicitamente uma melhoria por IA.",
  ],
];

export function HomePage() {
  const navigate = useNavigate();
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [pageDragging, setPageDragging] = useState(false);
  const [droppedFile, setDroppedFile] = useState<File | null>(null);
  const clearError = useCallback(() => setError(null), []);
  const submit = async (file: File, language: string, original: File) => {
    setUploading(true);
    setError(null);
    try {
      const job = await uploadTranscription(file, language, setProgress);
      saveToken(job.id, job.access_token);
      rememberLocalMedia(job.id, original);
      navigate(`/processando/${job.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Falha ao enviar arquivo.");
      setUploading(false);
    }
  };
  return (
    <div
      className="relative"
      onDragEnter={(event) => {
        event.preventDefault();
        setPageDragging(true);
      }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => {
        // Passar por cima de um filho também dispara "dragleave": só conta quando sai da página.
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setPageDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setPageDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) {
          setError(null);
          // Só seleciona, não envia: validação, idioma e extração continuam passando pelo card.
          setDroppedFile(file);
        }
      }}
    >
      {pageDragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-5">
          <p className="rounded-xl bg-white px-8 py-6 text-xl font-bold text-cobalt">
            Solte para escolher este arquivo
          </p>
        </div>
      )}
      <section className="shell grid items-start gap-8 pb-16 pt-10 lg:grid-cols-[5fr_7fr] lg:gap-14 lg:pb-24 lg:pt-16">
        <div className="lg:pt-4">
          <h1 className="text-balance text-4xl font-extrabold leading-[1.05] tracking-[-0.03em] text-ink sm:text-5xl lg:text-6xl">
            Seu áudio vira texto. Simples assim.
          </h1>
          <p className="mt-5 max-w-[36ch] text-lg leading-8 text-slate-600">
            Envie um áudio ou vídeo e receba a transcrição com o tempo de cada fala. Sem cadastro e sem
            cartão.
          </p>
        </div>
        <UploadCard
          onSubmit={submit}
          uploading={uploading}
          uploadProgress={progress}
          error={error}
          droppedFile={droppedFile}
          onFileChange={clearError}
        />
      </section>
      <section id="como-funciona" className="shell scroll-mt-10 pb-16 lg:pb-24">
        <h2 className="text-3xl font-extrabold tracking-tight">Como funciona</h2>
        <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-10">
          {steps.map(({ title, text }, index) => (
            <li key={title} className="flex gap-4">
              <span aria-hidden="true" className="w-5 shrink-0 text-3xl font-extrabold leading-8 text-cobalt">
                {index + 1}
              </span>
              <div>
                <h3 className="text-lg font-bold leading-8">{title}</h3>
                <p className="mt-1 leading-7 text-slate-600">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
      <AdSlot client={publicConfig.adsenseClient} slot={publicConfig.adsenseHomeSlot} />
      <section className="shell grid items-start gap-8 pb-16 lg:grid-cols-[5fr_7fr] lg:gap-14 lg:pb-24">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight">Texto pronto para usar</h2>
          <p className="mt-4 leading-7 text-slate-600">
            Toque em um horário para ouvir aquele trecho e conferir nomes e números. Depois, copie ou baixe no
            formato que precisar:
          </p>
          <dl className="mt-5 space-y-2">
            {formats.map(([name, use]) => (
              <div key={name} className="flex gap-4 leading-7">
                <dt className="w-24 shrink-0 font-bold">{name}</dt>
                <dd className="text-slate-600">{use}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-5 leading-7 text-slate-600">
            Se quiser, a IA revisa o texto e separa resumo, decisões e tarefas. O original é sempre mantido.
          </p>
        </div>
        <figure className="rounded-2xl border border-line p-5 sm:p-8">
          <figcaption className="text-sm text-slate-600">Exemplo de transcrição</figcaption>
          <div className="mt-4 space-y-4 text-lg leading-8">
            {example.map(([time, text], index) => (
              <div key={time} className="flex flex-col sm:flex-row sm:gap-5">
                <span className="w-14 shrink-0 text-base font-semibold tabular-nums leading-8 text-cobalt">
                  {time}
                </span>
                <p>
                  <span
                    className={index === 0 ? "rounded-sm bg-marker box-decoration-clone py-0.5" : undefined}
                  >
                    {text}
                  </span>
                </p>
              </div>
            ))}
          </div>
        </figure>
      </section>
      <section className="bg-mist py-16 lg:py-20">
        <div className="shell grid gap-6 lg:grid-cols-[5fr_7fr] lg:gap-14">
          <h2 className="text-3xl font-extrabold tracking-tight">Privacidade não é detalhe</h2>
          <ul className="max-w-[65ch] space-y-4 leading-7 text-slate-700">
            <li>
              {publicConfig.transcriptionProvider !== "local"
                ? "O áudio vai ao Groq, um provedor externo nos Estados Unidos, só para ser transcrito."
                : "A transcrição acontece no nosso servidor. O áudio não é enviado a terceiros."}
            </li>
            <li>
              O arquivo é apagado depois do processamento, e o texto expira em {publicConfig.retentionHours}{" "}
              horas. Você também pode excluir tudo na hora.
            </li>
            <li>O texto só vai ao Gemini se você pedir a revisão por IA.</li>
            <li>Só quem tem o link de acesso consegue abrir a transcrição.</li>
          </ul>
        </div>
      </section>
      <section
        id="faq"
        className="shell grid scroll-mt-10 gap-6 pt-16 lg:grid-cols-[5fr_7fr] lg:gap-14 lg:pt-20"
      >
        <h2 className="text-3xl font-extrabold tracking-tight">Perguntas frequentes</h2>
        <div className="divide-y divide-line border-y border-line">
          {faqs.map(([question, answer]) => (
            <details key={question} className="group">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-3 text-lg font-semibold [&::-webkit-details-marker]:hidden">
                {question}
                <Plus
                  size={20}
                  aria-hidden="true"
                  className="shrink-0 text-cobalt transition-transform group-open:rotate-45"
                />
              </summary>
              <p className="max-w-[65ch] pb-5 leading-7 text-slate-600">{answer}</p>
            </details>
          ))}
        </div>
      </section>
      <AdSlot client={publicConfig.adsenseClient} slot={publicConfig.adsenseFooterSlot} />
    </div>
  );
}
