/**
 * @generated SignedSource<<717ad7ca436ef756fabc1f31bb770706>>
 * @lightSyntaxTransform
 */

/* tslint:disable */
/* eslint-disable */
// @ts-nocheck

import { ConcreteRequest } from 'relay-runtime';
export type cliAddRepeatPlayPuzzlesMutation$variables = {
  bucket: string;
  from: number;
  gameSlug: string;
  poolVersion: string;
  puzzles: ReadonlyArray<string>;
  token: string;
};
export type cliAddRepeatPlayPuzzlesMutation$data = {
  readonly addRepeatPlayPuzzles: {
    readonly bucketCounts: any;
  } | null | undefined;
};
export type cliAddRepeatPlayPuzzlesMutation = {
  response: cliAddRepeatPlayPuzzlesMutation$data;
  variables: cliAddRepeatPlayPuzzlesMutation$variables;
};

const node: ConcreteRequest = (function(){
var v0 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "bucket"
},
v1 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "from"
},
v2 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "gameSlug"
},
v3 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "poolVersion"
},
v4 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "puzzles"
},
v5 = {
  "defaultValue": null,
  "kind": "LocalArgument",
  "name": "token"
},
v6 = [
  {
    "alias": null,
    "args": [
      {
        "kind": "Variable",
        "name": "bucket",
        "variableName": "bucket"
      },
      {
        "kind": "Variable",
        "name": "from",
        "variableName": "from"
      },
      {
        "kind": "Variable",
        "name": "gameSlug",
        "variableName": "gameSlug"
      },
      {
        "kind": "Variable",
        "name": "poolVersion",
        "variableName": "poolVersion"
      },
      {
        "kind": "Variable",
        "name": "puzzles",
        "variableName": "puzzles"
      },
      {
        "kind": "Variable",
        "name": "token",
        "variableName": "token"
      }
    ],
    "concreteType": "McpRepeatPlayPoolVersion",
    "kind": "LinkedField",
    "name": "addRepeatPlayPuzzles",
    "plural": false,
    "selections": [
      {
        "alias": null,
        "args": null,
        "kind": "ScalarField",
        "name": "bucketCounts",
        "storageKey": null
      }
    ],
    "storageKey": null
  }
];
return {
  "fragment": {
    "argumentDefinitions": [
      (v0/*:: as any*/),
      (v1/*:: as any*/),
      (v2/*:: as any*/),
      (v3/*:: as any*/),
      (v4/*:: as any*/),
      (v5/*:: as any*/)
    ],
    "kind": "Fragment",
    "metadata": null,
    "name": "cliAddRepeatPlayPuzzlesMutation",
    "selections": (v6/*:: as any*/),
    "type": "Mutation",
    "abstractKey": null
  },
  "kind": "Request",
  "operation": {
    "argumentDefinitions": [
      (v5/*:: as any*/),
      (v2/*:: as any*/),
      (v3/*:: as any*/),
      (v0/*:: as any*/),
      (v1/*:: as any*/),
      (v4/*:: as any*/)
    ],
    "kind": "Operation",
    "name": "cliAddRepeatPlayPuzzlesMutation",
    "selections": (v6/*:: as any*/)
  },
  "params": {
    "cacheID": "87e7805b68aa04ba91ce8cd2f0a91b3a",
    "id": null,
    "metadata": {},
    "name": "cliAddRepeatPlayPuzzlesMutation",
    "operationKind": "mutation",
    "text": "mutation cliAddRepeatPlayPuzzlesMutation(\n  $token: String!\n  $gameSlug: String!\n  $poolVersion: String!\n  $bucket: String!\n  $from: Int!\n  $puzzles: [String!]!\n) {\n  addRepeatPlayPuzzles(token: $token, gameSlug: $gameSlug, poolVersion: $poolVersion, bucket: $bucket, from: $from, puzzles: $puzzles) {\n    bucketCounts\n  }\n}\n"
  }
};
})();

(node as any).hash = "0cb606962ca94d45c4c45b075545561b";

export default node;
