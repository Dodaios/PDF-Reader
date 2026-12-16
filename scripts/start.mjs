import { serve } from './host.mjs'

const { host } = await serve(Number(process.argv[2] ?? 4173))
console.log('PDF Reader is running at http://' + host + '/')
