import { graphql, query } from "../util/belay.js"
import type { cliAddRepeatPlayPuzzlesMutation } from "./__generated__/cliAddRepeatPlayPuzzlesMutation.graphql.js"

const addRepeatPlayPuzzlesMutation = graphql`
  mutation cliAddRepeatPlayPuzzlesMutation(
    $token: String!
    $gameSlug: String!
    $poolVersion: String!
    $bucket: String!
    $from: Int!
    $puzzles: [String!]!
  ) {
    addRepeatPlayPuzzles(token: $token, gameSlug: $gameSlug, poolVersion: $poolVersion, bucket: $bucket, from: $from, puzzles: $puzzles) {
      bucketCounts
    }
  }
`

/** Adds a run of puzzles to one bucket, the first of them numbered `from`, and answers with the version's bucket counts */
export const addRepeatPlayPuzzles = async (apiURL: string, variables: cliAddRepeatPlayPuzzlesMutation["variables"]) => {
  const { data, errors } = await query<cliAddRepeatPlayPuzzlesMutation>(addRepeatPlayPuzzlesMutation, {
    variables,
    url: `${apiURL}/graphql`,
  })
  if (errors?.length) throw new Error(errors.map((e) => e.message).join("; "))
  if (!data?.addRepeatPlayPuzzles) throw new Error(`No game named "${variables.gameSlug}" is accessible with that token.`)
  return data.addRepeatPlayPuzzles.bucketCounts as Record<string, number>
}
