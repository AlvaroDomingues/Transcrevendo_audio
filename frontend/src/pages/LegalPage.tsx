import { useLocation } from "react-router-dom";
import { publicConfig } from "../lib/publicConfig";

const pages: Record<string, { title: string; body: React.ReactNode }> = {
  privacidade: {
    title: "Política de privacidade",
    body: (
      <>
        <p>
          Coletamos apenas o arquivo enviado, metadados técnicos, IP transformado em hash com chave secreta
          para proteção contra abuso e o texto produzido. Não exigimos nome, conta ou cadastro.
        </p>
        <p>
          Em arquivos grandes, o áudio pode ser separado do vídeo no seu próprio navegador antes do envio.
          Essa etapa roda no seu computador e não usa serviços de terceiros; só o áudio resultante é enviado.
        </p>
        <h2>Retenção e exclusão</h2>
        <p>
          O arquivo bruto é removido depois da transcrição. Texto e metadados expiram em até{" "}
          {publicConfig.retentionHours} horas ou quando você solicita a exclusão manual.
        </p>
        <h2>Processamento por terceiros</h2>
        <p>
          {publicConfig.transcriptionProvider !== "local"
            ? "A transcrição é feita pelo Groq, um provedor externo nos Estados Unidos: seu áudio é enviado a ele somente para ser transcrito. O texto só é enviado ao Google Gemini quando você solicita explicitamente um recurso de IA. Evite enviar dados sensíveis e consulte também os termos e a política de privacidade do provedor."
            : "Whisper roda no servidor da aplicação. O texto só é enviado ao Google Gemini quando você solicita explicitamente um recurso de IA. Evite enviar dados sensíveis e consulte também os termos e a política de privacidade do provedor."}
        </p>
        <h2>Publicidade</h2>
        <p>
          Quando a publicidade estiver habilitada, Google e fornecedores autorizados poderão processar
          cookies, endereço IP e identificadores para exibir, medir e proteger anúncios. Anúncios
          personalizados dependem do consentimento e das opções disponíveis na sua região.
        </p>
        <h2>Treinamento</h2>
        <p>Não usamos arquivos ou textos enviados ao Transcreve para treinar nossos próprios modelos.</p>
      </>
    ),
  },
  termos: {
    title: "Termos de uso",
    body: (
      <>
        <p>
          Use o serviço apenas com conteúdo que você tem direito de processar. Não envie material ilegal,
          malicioso ou que viole direitos de terceiros.
        </p>
        <h2>Disponibilidade e limites</h2>
        <p>
          O serviço é oferecido sem garantia de disponibilidade contínua. Tamanho, duração, frequência de
          uploads e retenção podem ser ajustados para controlar abuso e custo operacional.
        </p>
        <h2>Responsabilidade</h2>
        <p>
          Revise toda transcrição antes de decisões jurídicas, médicas, financeiras ou profissionais. O
          reconhecimento automático pode errar nomes, números e contexto.
        </p>
      </>
    ),
  },
  cookies: {
    title: "Política de cookies",
    body: (
      <>
        <p>
          O acesso à transcrição é guardado no armazenamento de sessão do navegador, e não em um cookie de
          conta. Esse dado é removido quando a sessão termina.
        </p>
        <h2>Cookies de publicidade</h2>
        <p>
          Quando o Google AdSense estiver ativo, Google e outros fornecedores poderão usar cookies, endereço
          IP e identificadores para entrega, medição, limitação de frequência e prevenção de fraude em
          anúncios.
        </p>
        <p>
          Com seu consentimento, anúncios poderão ser personalizados com base em visitas anteriores a este e a
          outros sites. Quando exigido, uma plataforma de gestão de consentimento certificada será exibida
          antes do processamento para publicidade personalizada.
        </p>
        <h2>Suas escolhas</h2>
        <p>
          Você poderá recusar finalidades não essenciais na mensagem de consentimento. Também é possível
          controlar a personalização de anúncios nas configurações de anúncios do Google e no navegador.
        </p>
      </>
    ),
  },
  precisao: {
    title: "Aviso sobre precisão",
    body: (
      <>
        <p>
          Transcrição automática pode errar nomes, números, datas, siglas, idiomas e falas sobrepostas. Áudio
          com ruído, eco, microfone distante ou baixa qualidade aumenta erros.
        </p>
        <h2>Revisão por IA</h2>
        <p>
          Gemini pode modificar fatos ou termos. O original permanece disponível para comparação. Nunca trate
          uma versão revisada como registro oficial sem conferência humana.
        </p>
      </>
    ),
  },
  contato: {
    title: "Contato",
    body: (
      <>
        {publicConfig.supportEmail ? (
          <p>
            Para suporte, privacidade ou solicitações relacionadas ao serviço, escreva para{" "}
            <a href={`mailto:${publicConfig.supportEmail}`}>{publicConfig.supportEmail}</a>.
          </p>
        ) : (
          <p>O canal de suporte ainda não foi configurado neste ambiente de desenvolvimento.</p>
        )}
        <h2>Exclusão</h2>
        <p>
          A exclusão é imediata pelo botão presente na tela de resultado. Sem o token da sessão, o resultado
          não pode ser recuperado.
        </p>
      </>
    ),
  },
};

export function LegalPage() {
  // Cada página legal tem rota própria (/privacidade, /termos...): o conteúdo vem do caminho.
  const page = useLocation().pathname.replace(/^\/+|\/+$/g, "");
  const content = pages[page] ?? pages.privacidade;
  return (
    <article className="prose-page shell max-w-3xl py-14">
      <h1>{content.title}</h1>
      <p className="mb-8 text-sm text-slate-500">Última atualização: 24 de julho de 2026</p>
      {content.body}
    </article>
  );
}
