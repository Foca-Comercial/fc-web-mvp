// ==================================================
// Parser de Server-Sent Events (text/event-stream)
// ==================================================
// El stream del tiempo real se lee con fetch (EventSource no permite enviar el header
// Authorization), así que el formato se interpreta aquí. Sigue el estándar:
// https://html.spec.whatwg.org/multipage/server-sent-events.html#event-stream-interpretation
//
//   const parser = new SseParser();
//   for (const message of parser.feed(textChunk)) { … }
//
// - Un mensaje termina con una línea vacía; los trozos que llegan por la red pueden cortar
//   un mensaje (o una línea, o un \r\n) por la mitad: se guarda lo pendiente hasta el
//   siguiente `feed`.
// - Las líneas que empiezan por ":" son comentarios (el ping del servidor) y se ignoran.
// - Varias líneas `data:` se unen con "\n". Sin `event:` el tipo es "message".
// - `retry:` solo se acepta si es un entero.
// Sin dependencias: es lógica pura.

export interface SseMessage {
	event: string;
	data: string;
	id: string | null;
	retry: number | null;
}

export class SseParser {
	private buffer = '';
	private event = '';
	private data: string[] = [];
	private id: string | null = null;
	private retry: number | null = null;
	private pendingCR = false; // el trozo anterior terminó en "\r": si este empieza con "\n", es el mismo salto

	feed(chunk: string): SseMessage[] {
		let text = chunk;
		if (this.pendingCR && text.startsWith('\n')) text = text.slice(1);
		this.pendingCR = text.endsWith('\r');

		this.buffer += text;
		const lines = this.buffer.split(/\r\n|\r|\n/);
		// La última parte no terminó con salto de línea: queda pendiente
		this.buffer = lines.pop() ?? '';

		const messages: SseMessage[] = [];
		for (const line of lines) {
			const message = this.processLine(line);
			if (message) messages.push(message);
		}
		return messages;
	}

	private processLine(line: string): SseMessage | null {
		if (line === '') return this.dispatch();
		if (line.startsWith(':')) return null; // comentario (ping)

		const colon = line.indexOf(':');
		const field = colon === -1 ? line : line.slice(0, colon);
		let value = colon === -1 ? '' : line.slice(colon + 1);
		if (value.startsWith(' ')) value = value.slice(1);

		switch (field) {
			case 'event':
				this.event = value;
				break;
			case 'data':
				this.data.push(value);
				break;
			case 'id':
				if (!value.includes('\0')) this.id = value;
				break;
			case 'retry':
				if (/^\d+$/.test(value)) this.retry = Number(value);
				break;
			// Campos desconocidos: se ignoran
		}
		return null;
	}

	private dispatch(): SseMessage | null {
		const hasData = this.data.length > 0;
		const message: SseMessage = {
			event: this.event || 'message',
			data: this.data.join('\n'),
			id: this.id,
			retry: this.retry,
		};
		// `retry` solo, sin datos ni evento, también se entrega (configura la reconexión)
		const deliver = hasData || this.event !== '' || this.retry !== null;
		this.event = '';
		this.data = [];
		this.retry = null;
		return deliver ? message : null;
	}
}
