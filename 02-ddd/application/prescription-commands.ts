// Os comandos da camada de aplicação, em tipos primitivos.
//
// Eles são a fronteira do modelo: do lado de fora tudo é `string` e `number`,
// porque é o que chega de um corpo JSON; do lado de dentro tudo é objeto de
// valor, porque é o que o domínio fala. A tradução de um para o outro é
// trabalho da camada de aplicação e acontece num lugar só — o
// `PrescribingContextAssembler`. Deixar `string` entrar no agregado faria os
// objetos de valor serem opcionais na prática, e um objeto de valor opcional
// não é uma fronteira.
export interface DosageCommand {
  readonly amount: number
  readonly unit: string
  readonly frequencyPerDay: number
  readonly durationDays: number
}

export interface PrescriptionItemCommand {
  readonly medicationId: string
  readonly dosage: DosageCommand
  /**
   * A justificativa de não-substituição, em texto cru.
   *
   * OPCIONAL AQUI E OBRIGATÓRIA NO MODELO, e a assimetria é deliberada: isto é
   * um corpo JSON, onde a ausência de um campo é a forma normal de dizer "não
   * há", e o modelo é onde a ausência precisa ser declarada. A tradução de uma
   * para a outra acontece num lugar só — `PrescribingContextAssembler` —, que
   * é o mesmo lugar onde `string` vira objeto de valor.
   */
  readonly substitutionRefusalReason?: string | null
}

/**
 * A autorização de um segundo prescritor como ela chega da borda: tipos
 * primitivos, com a data em `YYYY-MM-DD`. Vira
 * `SecondPrescriberAuthorization` no assembler, nunca antes.
 */
export interface SecondPrescriberAuthorizationCommand {
  readonly authorizedBy: string
  readonly authorizedOn: string
}

export interface IssuePrescriptionCommand {
  readonly patientId: string
  readonly prescribedBy: string
  readonly issuedOn: string
  readonly items: readonly PrescriptionItemCommand[]
  /**
   * O dado novo da MUDANÇA #1. Opcional porque a imensa maioria das
   * prescrições não tem segundo prescritor: só medicamento controlado acima
   * do limiar de duração exige um.
   */
  readonly authorization?: SecondPrescriberAuthorizationCommand
}

export interface RenewPrescriptionCommand {
  readonly renewedOn: string
  readonly original: IssuePrescriptionCommand
}

/**
 * O que a aplicação devolve quando a prescrição é emitida.
 *
 * A identidade SAI daqui, mesmo que a tabela de conformidade a descarte. Uma
 * prescrição é uma entidade: quem a emitiu tem direito de saber qual é, e a
 * borda REST a devolve. É a fachada de conformidade que a joga fora, porque o
 * contrato comum às duas arquiteturas só fala de desfecho e código.
 */
export interface PrescriptionIssued {
  readonly prescriptionId: string
  readonly issuedOn: string
  readonly itemCount: number
  /** Preenchido só numa renovação: a prescrição que deu origem a esta. */
  readonly renewedFrom: string | null
}

/**
 * O que a rota de leitura da mudança #1 devolve: a autorização guardada com
 * uma prescrição, em tipos primitivos.
 *
 * Primitivos e não o objeto de valor, pelo mesmo motivo de sempre: deixar
 * `SecondPrescriberAuthorization` atravessar a fronteira faria a borda conhecer
 * o formato interno do modelo.
 */
export interface PrescriptionAuthorization {
  readonly prescriptionId: string
  /** `null` quando a prescrição existe e ninguém a autorizou. */
  readonly authorization: {
    readonly authorizedBy: string
    readonly authorizedOn: string
  } | null
}
