import { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { assistantController } from './assistant.controller'

export const assistantModule: FastifyPluginAsyncZod = async (app) => {
    await app.register(assistantController, { prefix: '/v1/assistant' })
}
