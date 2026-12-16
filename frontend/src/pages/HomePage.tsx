import { useCallback, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, Download, FileUp, LockKeyhole, Sparkles, Waves } from "lucide-react";
import { AdSlot } from "../components/AdSlot";
import { UploadCard } from "../components/UploadCard";
import { saveToken, uploadTranscription } from "../lib/api";
import { rememberLocalMedia } from "../lib/localMedia";
import { publicConfig } from "../lib/publicConfig";

const steps = [
  { icon: FileUp, title: "1. Envie seu arquivo", text: "Arraste e solte ou selecione seu áudio ou vídeo." },
  {
    icon: Waves,
    title: "2. A gente transcreve",
    text:
      publicConfig.transcriptionProvider !== "local"
        ? "Enviamos seu áudio para um provedor externo de transcrição (Groq)."
        : "Processamos localmente com tecnologia Whisper.",
  },
  { icon: Download, title: "3. Receba seu texto", text: "Copie ou exporte em quatro formatos." },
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
        event.preventDefault();
        setPageDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setPageDragging(false);
        const file = event.dataTransfer.files[0];
        if (file) {
          setError(null);
          // Só seleciona: validação, idioma e extração continuam passando pelo card.
          setDroppedFile(file);
        }
      }}
    >
      {pageDragging && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm">
          <div className="rounded-xl border-2 border-dashed border-cobalt bg-white p-8 text-center">
            <span className="text-xl font-extrabold text-cobalt">Solte para enviar</span>
            <p className="mt-2 text-sm text-slate-600">Solte o arquivo aqui para iniciar a transcrição</p>
          </div>
        </div>
      )}
      <>
        <section className="relative overflow-hidden pb-4 pt-14 sm:pt-20">
          <div className="shell text-center">
            <h1 className="text-4xl font-black tracking-[-0.035em] text-ink sm:text-5xl">
              Seu áudio vira texto. Simples assim.
            </h1>
            <p className="mx-auto mt-4 max-w-2xl text-lg leading-8 text-slate-600">
              Envie seu áudio ou vídeo e receba a transcrição em poucos minutos. Sem cadastro e sem cartão.
            </p>
            <UploadCard
              onSubmit={submit}
              uploading={uploading}
              uploadProgress={progress}
              error={error}
              droppedFile={droppedFile}
              onFileChange={clearError}
            />
          </div>
        </section>
        <section id="como-funciona" className="shell scroll-mt-20 py-14">
          <h2 className="text-center text-3xl font-extrabold tracking-tight">Como funciona</h2>
          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {steps.map(({ icon: Icon, title, text }) => (
              <article key={title} className="flex gap-4 md:block md:text-center">
                <div className="mb-4 inline-flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-blue-50 text-cobalt">
                  <Icon aria-hidden="true" />
                </div>
                <div>
                  <h3 className="font-bold">{title}</h3>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{text}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
        <AdSlot client={publicConfig.adsenseClient} slot={publicConfig.adsenseHomeSlot} />
        <section className="border-y border-line bg-mist py-16">
          <div className="shell grid items-center gap-10 md:grid-cols-[1fr_1.1fr]">
            <LockKeyhole className="mx-auto text-mint" size={110} strokeWidth={1.2} aria-hidden="true" />
            <div>
              <h2 className="text-3xl font-extrabold tracking-tight">Privacidade não é detalhe</h2>
              <p className="mt-4 leading-7 text-slate-600">
                {publicConfig.transcriptionProvider !== "local"
                  ? "A transcrição principal acontece em um provedor externo (Groq). Arquivo bruto é removido depois do processamento. Resultado expira automaticamente. Você também pode apagar tudo imediatamente."
                  : "Transcrição principal acontece no servidor com Whisper open source. Arquivo bruto é removido depois do processamento. Resultado expira automaticamente. Você também pode apagar tudo imediatamente."}
              </p>
              <ul className="mt-5 space-y-3 text-sm text-slate-700">
                {[
                  publicConfig.transcriptionProvider !== "local"
                    ? "Áudio enviado ao Groq só para transcrever"
                    : "Nenhum arquivo usado para treinamento",
                  "Gemini somente após sua escolha",
                  "Acesso protegido por token da sessão",
                ].map((item) => (
                  <li key={item} className="flex gap-2">
                    <CheckCircle2 className="text-mint" size={19} aria-hidden="true" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
        <section className="shell py-16">
          <div className="grid gap-10 md:grid-cols-2">
            <div>
              <Sparkles className="text-cobalt" aria-hidden="true" />
              <h2 className="mt-4 text-3xl font-extrabold tracking-tight">Texto pronto para usar</h2>
              <p className="mt-4 leading-7 text-slate-600">
                Timestamps, idioma detectado e legendas incluídos. Revisão, resumo, tópicos e tarefas por IA
                ficam opcionais; original nunca é substituído.
              </p>
            </div>
            <div id="faq" className="scroll-mt-20">
              <h2 className="text-2xl font-extrabold">Perguntas frequentes</h2>
              <div className="mt-5 divide-y divide-line border-y border-line">
                {faqs.map(([question, answer]) => (
                  <details key={question} className="group py-4">
                    <summary className="cursor-pointer list-none pr-6 font-semibold marker:hidden">
                      {question}
                      <span className="float-right text-cobalt group-open:rotate-45">+</span>
                    </summary>
                    <p className="mt-3 pr-8 text-sm leading-6 text-slate-600">{answer}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        </section>
        <AdSlot client={publicConfig.adsenseClient} slot={publicConfig.adsenseFooterSlot} />
      </>
    </div>
  );
}
