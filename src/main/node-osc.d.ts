declare module 'node-osc' {
  export class Client {
    constructor(host: string, port: number)
    close(cb?: () => void): void
    send(...args: unknown[]): void
  }
}
