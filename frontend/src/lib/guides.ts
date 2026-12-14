export interface GuideSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface Guide {
  slug: string;
  title: string;
  description: string;
  sections: GuideSection[];
}

export const guides: Guide[] = [
  {
    slug: "transcrever-audio",
    title: "Como transcrever áudio para texto",
    description:
      "Um fluxo prático para preparar o arquivo, revisar o resultado e exportar uma transcrição confiável.",
    sections: [
      {
        heading: "Prepare o áudio antes do envio",
        paragraphs: [
          "A qualidade da transcrição começa na gravação. Voz próxima ao microfone, volume estável e pouco ruído ajudam mais do que converter o arquivo para um formato sofisticado. Fones com microfone costumam funcionar melhor do que um celular distante no centro da sala.",
          "Se a gravação tiver longos períodos de silêncio ou trechos que não serão usados, corte-os antes do envio. Isso reduz tempo de fila e torna a revisão mais rápida.",
        ],
        bullets: [
          "Evite música de fundo e eco.",
          "Não aumente artificialmente um áudio já distorcido.",
          "Escolha o idioma quando souber; use detecção automática apenas quando necessário.",
        ],
      },
      {
        heading: "Transcreva e acompanhe o processamento",
        paragraphs: [
          "Selecione o arquivo na página inicial e inicie a transcrição. O upload e o processamento são etapas diferentes: depois do envio, o servidor valida o conteúdo, converte o áudio e executa o reconhecimento de voz.",
          "Arquivos longos levam mais tempo e podem aguardar outros trabalhos. Mantenha a aba aberta para acompanhar o progresso; o token de acesso fica somente na sessão atual do navegador.",
        ],
      },
      {
        heading: "Revise antes de publicar",
        paragraphs: [
          "Confira nomes próprios, números, datas, siglas e termos técnicos ouvindo o trecho original. Falas simultâneas e mudanças rápidas de locutor são fontes comuns de erro.",
          "Use TXT para texto corrido, SRT ou VTT para legendas e JSON quando outro sistema precisar de timestamps estruturados. A revisão automática por IA é opcional e também exige conferência humana.",
        ],
      },
    ],
  },
  {
    slug: "video-para-legenda",
    title: "Como transformar vídeo em legenda",
    description: "Entenda como gerar SRT ou VTT, revisar tempos e escolher o formato para cada plataforma.",
    sections: [
      {
        heading: "O áudio do vídeo é o que importa",
        paragraphs: [
          "Para criar legendas, o sistema extrai a faixa de áudio do vídeo. Resolução e qualidade visual não melhoram o reconhecimento; clareza das vozes, volume e ruído são os fatores decisivos.",
          "Em vídeos grandes, o próprio site separa só o áudio no seu navegador antes de enviar, quando o navegador permite (Chrome, Edge e Safari recentes). O envio fica muitas vezes menor e a transcrição não perde nada, porque a imagem não é usada. Se o navegador não conseguir, o vídeo original é enviado normalmente.",
        ],
      },
      {
        heading: "Escolha SRT ou VTT",
        paragraphs: [
          "SRT é amplamente aceito por editores, players e redes sociais. VTT é comum em players web e permite recursos próprios do padrão WebVTT. Ambos guardam blocos de texto associados a horários de início e fim.",
          "Importe o arquivo no editor de vídeo e confira se o primeiro bloco começa junto da fala. Uma diferença constante pode ser corrigida deslocando toda a faixa; diferenças que crescem ao longo do vídeo exigem revisar o material ou a taxa de reprodução.",
        ],
      },
      {
        heading: "Quebre e revise as linhas",
        paragraphs: [
          "Legendas automáticas podem produzir blocos longos. Para leitura confortável, prefira frases curtas, duas linhas no máximo e quebras em pausas naturais. Evite separar artigo e substantivo ou nome e sobrenome.",
          "A versão revisada por IA não substitui timestamps. Para preservar sincronização, SRT e VTT continuam ligados ao texto original segmentado.",
        ],
      },
    ],
  },
  {
    slug: "txt-srt-vtt",
    title: "Diferença entre TXT, SRT, VTT e JSON",
    description:
      "Compare os quatro formatos de exportação e escolha o mais adequado para texto, legenda ou integração.",
    sections: [
      {
        heading: "TXT: simples e universal",
        paragraphs: [
          "TXT contém apenas texto e abre em praticamente qualquer editor. É a melhor escolha para copiar uma entrevista, preparar uma ata ou iniciar uma revisão editorial.",
          "O formato não preserva estilo complexo. Se você precisa relacionar cada trecho ao momento do áudio, use um formato com timestamps.",
        ],
      },
      {
        heading: "SRT e VTT: legendas sincronizadas",
        paragraphs: [
          "SRT organiza cada legenda por número, horário inicial, horário final e texto. VTT usa uma estrutura semelhante, começa com o cabeçalho WEBVTT e é especialmente adequado a players HTML.",
          "A plataforma de destino normalmente informa qual extensão aceita. Quando ambas são aceitas, SRT tende a ser a opção mais portátil; VTT integra melhor com aplicações web.",
        ],
      },
      {
        heading: "JSON: dados para sistemas",
        paragraphs: [
          "JSON inclui o texto e os segmentos em uma estrutura legível por programas. Ele é útil para indexação, busca, análise ou importação em outro produto.",
          "Para leitura humana comum, JSON adiciona detalhes desnecessários. Guarde-o quando pretende automatizar etapas ou precisa preservar os tempos de forma estruturada.",
        ],
      },
    ],
  },
  {
    slug: "melhorar-transcricao",
    title: "Como melhorar a qualidade de uma transcrição",
    description: "Ações concretas na gravação e na revisão que reduzem erros de reconhecimento de voz.",
    sections: [
      {
        heading: "Melhore a captação",
        paragraphs: [
          "A maior melhoria acontece antes de gravar. Aproxime o microfone, reduza superfícies que causam eco e peça para uma pessoa falar de cada vez. Faça um teste curto e escute com fones.",
          "Em reuniões, um microfone central pode deixar todas as vozes distantes. Dois microfones ou uma fonte individual por participante produzem resultados melhores quando a ferramenta de gravação permite.",
        ],
      },
      {
        heading: "Evite conversões desnecessárias",
        paragraphs: [
          "Converter MP3 para WAV não recupera detalhes perdidos. Use o arquivo original sempre que possível. Uma conversão só ajuda quando corrige incompatibilidade, volume extremamente baixo ou canais configurados de forma incorreta.",
          "Não aplique redução de ruído agressiva sem comparar o resultado: filtros fortes podem apagar consoantes e deixar a voz menos inteligível para pessoas e modelos.",
        ],
      },
      {
        heading: "Revise com prioridades",
        paragraphs: [
          "Comece por nomes, valores, datas, endereços e decisões. Depois confira trechos marcados por pausas estranhas ou frases sem sentido. Um glossário com nomes e termos recorrentes torna a revisão consistente.",
          "Resumo e revisão por IA ajudam a organizar, mas podem introduzir informação ou alterar o sentido. Compare sempre com a transcrição original e, em conteúdo crítico, com o áudio.",
        ],
      },
    ],
  },
  {
    slug: "limites-reconhecimento-voz",
    title: "Limitações do reconhecimento de voz",
    description:
      "Saiba onde a transcrição automática costuma falhar e quando a revisão humana é indispensável.",
    sections: [
      {
        heading: "O modelo não entende como uma pessoa",
        paragraphs: [
          "Reconhecimento de voz estima palavras a partir do som e do contexto estatístico. Uma frase plausível pode ser produzida mesmo quando o áudio está ambíguo. Isso explica erros convincentes em nomes, números e termos pouco frequentes.",
          "Sotaques não são um problema por si só, mas combinações pouco representadas, fala muito rápida ou dicção reduzida podem aumentar a taxa de erro.",
        ],
      },
      {
        heading: "Falas sobrepostas e identificação de pessoas",
        paragraphs: [
          "Quando duas pessoas falam ao mesmo tempo, partes de ambas podem desaparecer ou se misturar. O Transcreve não promete identificar automaticamente cada locutor.",
          "Para atas formais, entrevistas e pesquisas, marque os participantes durante a revisão. Se a identificação for essencial, use uma ferramenta de diarização e confira manualmente cada troca.",
        ],
      },
      {
        heading: "Conteúdo crítico exige conferência",
        paragraphs: [
          "Não use uma transcrição automática sem revisão como prova única ou base de decisão médica, jurídica, financeira ou de segurança. Preserve o áudio original fora do serviço pelo período necessário ao seu processo.",
          "A transcrição é uma ferramenta de produtividade. A responsabilidade pela interpretação, publicação e correção final continua sendo humana.",
        ],
      },
    ],
  },
  {
    slug: "formatos-suportados",
    title: "Formatos de áudio e vídeo suportados",
    description:
      "Veja os contêineres aceitos, por que extensão não garante validade e como preparar arquivos menores.",
    sections: [
      {
        heading: "Áudio e vídeo aceitos",
        paragraphs: [
          "O upload aceita MP3, WAV, M4A, AAC, OGG, FLAC, MP4, MOV, AVI, MKV e WEBM. Esses nomes descrevem formatos ou contêineres; o conteúdo interno ainda precisa ser decodificável pelo FFmpeg.",
          "Renomear a extensão não converte um arquivo. O servidor verifica assinatura e tenta ler a mídia de verdade, rejeitando conteúdo vazio, corrompido ou incompatível.",
        ],
      },
      {
        heading: "Qual formato escolher",
        paragraphs: [
          "Para voz, MP3 ou M4A em qualidade moderada normalmente equilibram tamanho e clareza. WAV preserva áudio sem compressão, mas produz arquivos muito maiores. FLAC comprime sem perda e pode ser útil para arquivo de alta qualidade.",
          "Ao enviar vídeo, a imagem não participa da transcrição. Em arquivos grandes, o site extrai só o áudio no seu navegador antes do envio, quando há suporte; nada sai do seu computador nessa etapa. Se o arquivo ainda passar do limite de tamanho, exporte apenas a faixa de áudio em vez de reduzir a resolução.",
        ],
      },
      {
        heading: "Duração, tamanho e privacidade",
        paragraphs: [
          "Tamanho e duração têm limites independentes. Um arquivo pequeno ainda pode ser longo, e um vídeo curto em alta resolução pode exceder o tamanho permitido.",
          "O arquivo bruto é apagado depois do processamento. Ainda assim, não envie material para o qual você não tenha autorização e evite dados sensíveis quando não forem necessários.",
        ],
      },
    ],
  },
];

export const guidesBySlug = Object.fromEntries(guides.map((guide) => [guide.slug, guide]));
