---
status: Draft
issue: 815
updated: 2026-12-30
---

# Finance through BBMka: enter and correct operations by message — spec (issue #815)

## Why

Entering money by hand is dull, and people slip in it. A member writes to BBMka in
Mattermost what happened and attaches the receipt; BBMka works out the rest, asks
what it cannot know, shows the entry and records it after a «да». The form of #389
stays for checking, for corrections by hand and for the days BBMka is down.

An agent makes mistakes as well. What protects the ledger is therefore the portal,
which checks every command as it checks a person, and not the agent's instruction.

## Prior decisions

- **Owner, 2026-12-30 (#735, #815):** entry through the agent first, the person
  confirms; the how-to page speaks of BBMka; a new project is agreed, not created.
- **ADR-002 §3:** the commands are a route layer over the public functions of
  `src/lib/finance`; no rule of money lives in the route or in BBMka.
- **ADR-003 §2:** the addresses belong to the portal surface, under `/api/p/*`.
- **Spec 339** kept AI-agent entry out of scope; this spec adds it as a surface over
  the same intake. EARS-501/502 (who may), 503 (source and its reference), 506
  (no document, no posting), 508 (what a request asks), 523 (who reads a document),
  526 (a missing purpose) and 532 (payees) stand unchanged.
- **Spec 736 §B, §C:** entry, similar operations, correction and its check.
- **Spec 201:** the edit audit records every write; EARS-7 there closes the list of
  sources, and this spec adds one.
- **Personal data.** On 2026-12-08 the owner accepted that everything in Mattermost,
  personal data included, may be read by BBMka's foreign model (holding decisions log,
  D-030, a recorded deviation from D-018/D-019). A receipt sent to BBMka falls under
  it. EARS-1218 keeps the portal from widening it.

| Concern                      | Covered by                                                                                               |
| ---------------------------- | -------------------------------------------------------------------------------------------------------- |
| who is writing               | BBMka's bridge reads the message from Mattermost itself; the member record holds the Mattermost identity |
| what they may do             | `finance-entry` and `finance-approve`, no new role                                                       |
| who changed what             | the edit audit, with a new source                                                                        |
| the same thing entered twice | the entry key and the source reference (specs 339, 736), the document digest                             |

Donor & benchmark pass: the donor is BBMka's existing task tools (the bridge holds the
credential, proves the requester from the message, reads back after a write). Taken
over: identity from the message, read-back. Not taken over: refusing on an exact
title match, which has no counterpart for money.

## Current behavior → replacement delta

| Today                                                    | After                                                          |
| -------------------------------------------------------- | -------------------------------------------------------------- |
| every finance address expects a person's browser session | one entrance for BBMka's bridge, limited to the commands below |
| BBMka searches and reads                                 | it also has finance commands                                   |
| operators load operations with one-time scripts          | a message is enough                                            |
| instructions for the budget only, in the knowledge base  | a page in the finance section with the whole cycle             |

## Requirements

### A. Who is acting

- **EARS-1201.** The portal shall accept a finance command only from BBMka's bridge,
  by a credential that opens these commands and nothing else.
- **EARS-1202.** A command shall name the Mattermost message it comes from and that
  message's author, both read from Mattermost by the bridge. The author shall never be
  taken from what the model wrote.
- **EARS-1203.** The portal shall find the member by that Mattermost identity and run
  the command with the finance roles the member holds at that moment. IF the member is
  not found, is a guest or has left, or the roles cannot be read, THEN the system shall
  refuse and write nothing.
- **EARS-1204.** Every write shall be recorded in the edit audit with the member as its
  author and BBMka as the way it came.

### B. Commands

- **EARS-1205.** The commands shall be these:

  | Command                                            | Must be known                                                                                             | Result                                                 |
  | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
  | expense from a company account                     | date, amount, currency, account, purpose, project, payee, document; product where the purpose asks for it | an operation                                           |
  | expense from a member's own money, or not yet paid | the same without the account; the date only when already paid                                             | a request, as on the requests page (spec 736 EARS-959) |
  | income                                             | date, amount, currency, account, project, document                                                        | an operation                                           |
  | contribution                                       | date, amount, currency, account, contributor, document                                                    | an operation                                           |
  | transfer                                           | date, amount, both accounts, document; the fee if any                                                     | an operation                                           |
  | exchange                                           | date, both amounts, both accounts, document; the fee if any                                               | an operation                                           |
  | add a document                                     | the operation or request, the file                                                                        | the document on it                                     |
  | correct, cancel                                    | the operation, what changes, the reason                                                                   | as spec 736 §C, with its refusals                      |
  | what waits                                         | —                                                                                                         | the member's drafts, and what waits for them           |
  | find an operation                                  | any of: payee, amount, dates                                                                              | operations with links to the register                  |

- **EARS-1206.** The portal shall serve the description of the commands, with their
  fields and rules, from one source. BBMka and the page of section E shall both read it.
- **EARS-1207.** The accounts, projects, products, purposes, articles and payees a
  command may name shall be read from the portal when the command runs. No list of them
  shall stand in BBMka's instruction.
- **EARS-1208.** IF a required field is missing or fits several records, THEN the
  system shall write nothing and answer with the field and the possible values, and
  BBMka shall ask one question at a time. It shall never pick a project, an account or
  an amount that the message, the document or the person did not give; a value it
  inferred shall be marked as inferred in the entry it shows.
- **EARS-1209.** IF a project, product, purpose, article or account does not exist, THEN
  BBMka shall not create it. A missing purpose becomes a proposal (spec 339 EARS-526);
  for the others it shall say who keeps the directories, and keep the draft. A new payee
  is created with the entry, as in the form (spec 339 EARS-532), after the similar names
  have been shown.

### C. Confirmation

- **EARS-1210.** Every command that writes shall have two steps. The first checks
  everything and returns the entry as it will be recorded, writing nothing to the
  ledger. The second records exactly that entry.
- **EARS-1211.** The second step shall need a message of the same person, in the same
  conversation, written after the entry was shown, whose text the bridge itself
  recognizes as a consent («да», «верно», «вноси»). Anything else is an answer to
  discuss, not a consent. A shown entry is valid for 24 hours; a change of any field
  shows it anew.
- **EARS-1212.** WHEN a holder of both roles confirms, the operation shall be posted. A
  holder of `finance-entry` alone leaves it filed in «Ждут проведения». A member with
  neither role can only file a request; BBMka shall say so before asking for the rest.
- **EARS-1213.** After a write BBMka shall read the result back from the portal and
  answer with its facts and a link. IF the answer of the portal was lost, THEN it shall
  read before trying again.

### D. Repeats, documents, failures

- **EARS-1214.** One shown entry shall be recorded at most once, however many times the
  consent arrives. The operation shall carry a link to the message it came from.
- **EARS-1215.** One message may hold several expenses. Each shall be shown and
  confirmed as its own line, and each shall keep its link to the message.
- **EARS-1216.** WHEN the document is already in the finance module, or a similar
  operation exists (spec 736 EARS-928), BBMka shall show it and ask before going on.
- **EARS-1217.** The document shall go from Mattermost to the portal through the bridge,
  unchanged, and be stored as one uploaded in the form.
- **EARS-1218.** The answers of the commands shall hold no content of a stored document
  and no note that the asking member may not read on the portal (spec 339 EARS-523).
- **EARS-1219.** IF the portal refuses, THEN BBMka shall pass on the portal's reason in
  its own words and change no value to get past it. IF the portal or BBMka is down, THEN
  nothing is recorded, and the person is told to use the form.
- **EARS-1220.** One switch on the portal shall turn the commands off at once, without a
  deploy of BBMka.

### E. The page «Как мы ведём финансы»

- **EARS-1221.** The finance section shall have the page «Как мы ведём финансы», open to
  every member, with the steps of the cycle in order: agree a budget, file an expense,
  approve and pay, record other movements, correct a mistake, check balances, read the
  results.
- **EARS-1222.** Each step shall say who does it, what to write to BBMka (an example to
  copy) or which section to open, and link to the details in the knowledge base. A step
  that the portal cannot do yet shall say so.
- **EARS-1223.** The page shall list the commands of EARS-1206 with their required
  fields, in Russian, and what BBMka will refuse to do.

## CRUD check

| Resource                          | Create               | Read          | Update                        | Delete                          |
| --------------------------------- | -------------------- | ------------- | ----------------------------- | ------------------------------- |
| operation without a request       | yes                  | find, link    | by correction                 | never; cancellation by reversal |
| request                           | yes                  | what waits    | on the requests page          | the author cancels it there     |
| approval and payment of a request | on the requests page | —             | #742                          | #742                            |
| shown, unconfirmed entry          | the first step       | in the thread | a changed field shows it anew | expires after 24 hours          |
| directories                       | payee only           | yes           | on the portal                 | on the portal                   |

Approving other people's requests stays on the portal on purpose: the first version does
not let a message in a chat decide about someone else's money.

## Acceptance scenarios

1. **An expense with a receipt.** A holder of both roles writes to BBMka «оплатили
   хостинг со счёта компании» and attaches the receipt. BBMka asks for the project, shows
   the entry, gets «да», answers with a link. The register shows the operation with the
   receipt, the link to the message, and the member as its author.
   _(EARS-1202…1205, 1208, 1210…1214, 1217)_
2. **My own card.** A member without roles writes about a subscription paid with their
   own card. BBMka files a request, and it waits for a decision on the requests page.
   _(EARS-1205, 1212)_
3. **An unknown project.** The member names a project that does not exist. BBMka says so,
   says who keeps the directories, creates nothing. _(EARS-1209)_
4. **Twice.** The same receipt is sent again the next day. BBMka shows the operation it
   already belongs to and asks. «Да» sent twice records one operation.
   _(EARS-1214, 1216)_
5. **Not a consent.** After the entry is shown the person writes «а какой там курс?», and
   another person writes «да». Nothing is recorded. _(EARS-1211)_
6. **A mistake.** «В операции по хостингу не тот проект, нужен портал»: BBMka finds the
   operation, shows the change, and after «да» the register shows three linked rows.
   Where the check of spec 736 refuses, BBMka says why and changes nothing.
   _(EARS-1205, 1219)_
7. **The page.** Any member opens «Как мы ведём финансы», copies an example, sends it to
   BBMka, and gets the entry to confirm. _(EARS-1206, 1221…1223)_

Verified by tests, not by the owner: EARS-1201, 1203 (left member, unreadable roles), 1204,
1207, 1218, 1220, and a command that names another author.

## Engineering decisions (lead)

- **HTTP commands, not an MCP server on the portal.** BBMka already reaches its tools
  through its own bridge, which proves the author. An MCP server open to other agents would
  need its own proof of who is asking; it can be added over the same functions later.
- **The credential lives with the bridge**, never with the model or in its sandbox.
- **Roles are read from the identity provider at the time of the command** with a
  read-only credential: today they exist only inside a browser session.
- **Schema.** The audit's list of sources gains `agent:<name>`; shown entries get a table
  of their own. One migration, after that of #389.

## Order of the builds

#389 → the portal's entrance and commands (A–D) → BBMka's side in the owner's
`sidorovanthon/bbm` repository against EARS-1201…1220 → the page (E) together with the
opening to the team.

## Out of scope

- Approving, paying and correcting requests by message: #742 first.
- Reading a statement and reconciling balances: #816.
- Verifying a document against an approved request: #390.
- Entry without a confirmation, for repeating payments: after experience with this version.
