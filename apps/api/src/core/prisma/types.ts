import { Prisma } from '../../generated/prisma/client.js';

/** A Prisma client inside `$transaction(async (tx) => ...)`. */
export type Tx = Prisma.TransactionClient;

export { Prisma };
