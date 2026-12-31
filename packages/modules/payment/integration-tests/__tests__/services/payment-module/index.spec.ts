import { IPaymentModuleService } from "@medusajs/framework/types"
import {
  Module,
  Modules,
  PaymentActions,
  promiseAll,
} from "@medusajs/framework/utils"
import { moduleIntegrationTestRunner } from "@medusajs/test-utils"
import { PaymentModuleService } from "@services"
import {
  createPaymentCollections,
  createPayments,
  createPaymentSessions,
} from "../../../__fixtures__"

jest.setTimeout(30000)

moduleIntegrationTestRunner<IPaymentModuleService>({
  moduleName: Modules.PAYMENT,
  testSuite: ({ MikroOrmWrapper, service }) => {
    describe("Payment Module Service", () => {
      beforeEach(() => {
        jest.clearAllMocks()
      })

      it(`should export the appropriate linkable configuration`, () => {
        const linkable = Module(Modules.PAYMENT, {
          service: PaymentModuleService,
        }).linkable

        expect(Object.keys(linkable)).toHaveLength(8)
        expect(Object.keys(linkable)).toEqual([
          "paymentCollection",
          "paymentSession",
          "payment",
          "capture",
          "refund",
          "refundReason",
          "accountHolder",
          "paymentProvider",
        ])

        Object.keys(linkable).forEach((key) => {
          delete linkable[key].toJSON
        })

        expect(linkable).toEqual({
          paymentCollection: {
            id: {
              linkable: "payment_collection_id",
              primaryKey: "id",
              serviceName: "payment",
              field: "paymentCollection",
              entity: "PaymentCollection",
            },
          },
          paymentSession: {
            id: {
              linkable: "payment_session_id",
              primaryKey: "id",
              serviceName: "payment",
              field: "paymentSession",
              entity: "PaymentSession",
            },
          },
          payment: {
            id: {
              linkable: "payment_id",
              primaryKey: "id",
              serviceName: "payment",
              field: "payment",
              entity: "Payment",
            },
          },
          capture: {
            id: {
              linkable: "capture_id",
              primaryKey: "id",
              serviceName: "payment",
              field: "capture",
              entity: "Capture",
            },
          },
          refund: {
            id: {
              linkable: "refund_id",
              primaryKey: "id",
              serviceName: "payment",
              field: "refund",
              entity: "Refund",
            },
          },
          refundReason: {
            id: {
              linkable: "refund_reason_id",
              primaryKey: "id",
              serviceName: "payment",
              field: "refundReason",
              entity: "RefundReason",
            },
          },
          accountHolder: {
            id: {
              linkable: "account_holder_id",
              primaryKey: "id",
              serviceName: "payment",
              field: "accountHolder",
              entity: "AccountHolder",
            },
          },
          paymentProvider: {
            id: {
              linkable: "payment_provider_id",
              primaryKey: "id",
              serviceName: "payment",
              field: "paymentProvider",
              entity: "PaymentProvider",
            },
          },
        })
      })

      describe("Payment Flow", () => {
        it("complete payment flow successfully", async () => {
          let paymentCollection = await service.createPaymentCollections({
            currency_code: "usd",
            amount: 200,
          })

          const paymentSession = await service.createPaymentSession(
            paymentCollection.id,
            {
              provider_id: "pp_system_default",
              amount: 200,
              currency_code: "usd",
              data: {},
              context: {
                customer: { id: "cus-id-1", email: "new@test.tsst" },
              },
            }
          )

          const payment = await service.authorizePaymentSession(
            paymentSession.id,
            {}
          )

          await service.capturePayment({
            amount: 200,
            payment_id: payment.id,
          })

          await service.completePaymentCollections(paymentCollection.id)

          paymentCollection = await service.retrievePaymentCollection(
            paymentCollection.id,
            { relations: ["payment_sessions", "payments.captures"] }
          )

          expect(paymentCollection).toEqual(
            expect.objectContaining({
              id: expect.any(String),
              currency_code: "usd",
              amount: 200,
              authorized_amount: 200,
              captured_amount: 200,
              status: "completed",
              deleted_at: null,
              completed_at: expect.any(Date),
              payment_sessions: [
                expect.objectContaining({
                  id: expect.any(String),
                  currency_code: "usd",
                  amount: 200,
                  provider_id: "pp_system_default",
                  status: "authorized",
                  authorized_at: expect.any(Date),
                }),
              ],
              payments: [
                expect.objectContaining({
                  id: expect.any(String),
                  amount: 200,
                  currency_code: "usd",
                  provider_id: "pp_system_default",
                  captures: [
                    expect.objectContaining({
                      amount: 200,
                    }),
                  ],
                }),
              ],
            })
          )
        })

        it("complete payment flow successfully when rounded numbers are equal", async () => {
          let paymentCollection = await service.createPaymentCollections({
            currency_code: "usd",
            amount: 200.129,
          })

          const paymentSession = await service.createPaymentSession(
            paymentCollection.id,
            {
              provider_id: "pp_system_default",
              amount: 200.129,
              currency_code: "usd",
              data: {},
              context: {
                customer: { id: "cus-id-1", email: "new@test.tsst" },
              },
            }
          )

          const payment = await service.authorizePaymentSession(
            paymentSession.id,
            {}
          )

          await service.capturePayment({
            amount: 200.13, // rounded from payment provider
            payment_id: payment.id,
          })

          await service.completePaymentCollections(paymentCollection.id)

          paymentCollection = await service.retrievePaymentCollection(
            paymentCollection.id,
            { relations: ["payment_sessions", "payments.captures"] }
          )

          expect(paymentCollection).toEqual(
            expect.objectContaining({
              id: expect.any(String),
              currency_code: "usd",
              amount: 200.129,
              authorized_amount: 200.129,
              captured_amount: 200.13,
              status: "completed",
              deleted_at: null,
              completed_at: expect.any(Date),
              payment_sessions: [
                expect.objectContaining({
                  id: expect.any(String),
                  currency_code: "usd",
                  amount: 200.129,
                  provider_id: "pp_system_default",
                  status: "authorized",
                  authorized_at: expect.any(Date),
                }),
              ],
              payments: [
                expect.objectContaining({
                  id: expect.any(String),
                  amount: 200.129,
                  currency_code: "usd",
                  provider_id: "pp_system_default",
                  captures: [
                    expect.objectContaining({
                      amount: 200.13,
                    }),
                  ],
                }),
              ],
            })
          )
        })

        it("should round captures to zero decimals for zero-decimal currencies", async () => {
          const paymentCollection = await service.createPaymentCollections({
            currency_code: "jpy",
            amount: 1999.6,
          })

          const paymentSession = await service.createPaymentSession(
            paymentCollection.id,
            {
              provider_id: "pp_system_default",
              amount: 1999.6,
              currency_code: "jpy",
              data: {},
            }
          )

          const payment = await service.authorizePaymentSession(
            paymentSession.id,
            {}
          )

          const captured = await service.capturePayment({
            amount: 2000,
            payment_id: payment.id,
          })

          expect(captured).toEqual(
            expect.objectContaining({
              captured_at: expect.any(Date),
              captures: [expect.objectContaining({ amount: 2000 })],
            })
          )
        })

        it("should round captures to the currency precision regardless of the server locale", async () => {
          const OriginalNumberFormat = Intl.NumberFormat
          const numberFormatSpy = jest
            .spyOn(Intl, "NumberFormat")
            .mockImplementation(
              (_locales, options) => new OriginalNumberFormat("de-DE", options)
            )

          try {
            const paymentCollection = await service.createPaymentCollections({
              currency_code: "eur",
              amount: 200.129,
            })

            const paymentSession = await service.createPaymentSession(
              paymentCollection.id,
              {
                provider_id: "pp_system_default",
                amount: 200.129,
                currency_code: "eur",
                data: {},
              }
            )

            const payment = await service.authorizePaymentSession(
              paymentSession.id,
              {}
            )

            const captured = await service.capturePayment({
              amount: 200.13,
              payment_id: payment.id,
            })

            expect(captured).toEqual(
              expect.objectContaining({
                captured_at: expect.any(Date),
                captures: [expect.objectContaining({ amount: 200.13 })],
              })
            )
          } finally {
            numberFormatSpy.mockRestore()
          }
        })

        it("should mark the payment and collection as captured when the capture rounds to the authorized amount for zero-decimal currencies", async () => {
          const paymentCollection = await service.createPaymentCollections({
            currency_code: "jpy",
            amount: 2000,
          })

          const paymentSession = await service.createPaymentSession(
            paymentCollection.id,
            {
              provider_id: "pp_system_default",
              amount: 2000,
              currency_code: "jpy",
              data: {},
            }
          )

          const payment = await service.authorizePaymentSession(
            paymentSession.id,
            {}
          )

          const captured = await service.capturePayment({
            amount: 1999.6,
            payment_id: payment.id,
          })

          expect(captured).toEqual(
            expect.objectContaining({
              captured_at: expect.any(Date),
              captures: [expect.objectContaining({ amount: 1999.6 })],
            })
          )

          const updatedCollection = await service.retrievePaymentCollection(
            paymentCollection.id
          )

          expect(updatedCollection).toEqual(
            expect.objectContaining({
              status: "completed",
              completed_at: expect.any(Date),
            })
          )
        })

        it("should set the collection status using the currency precision regardless of the server locale", async () => {
          const OriginalNumberFormat = Intl.NumberFormat
          const numberFormatSpy = jest
            .spyOn(Intl, "NumberFormat")
            .mockImplementation(
              (_locales, options) => new OriginalNumberFormat("de-DE", options)
            )

          try {
            const paymentCollection = await service.createPaymentCollections({
              currency_code: "eur",
              amount: 200.13,
            })

            const paymentSession = await service.createPaymentSession(
              paymentCollection.id,
              {
                provider_id: "pp_system_default",
                amount: 200.129,
                currency_code: "eur",
                data: {},
              }
            )

            const payment = await service.authorizePaymentSession(
              paymentSession.id,
              {}
            )

            const authorizedCollection =
              await service.retrievePaymentCollection(paymentCollection.id)

            expect(authorizedCollection.status).toBe("authorized")

            await service.capturePayment({
              amount: 200.129,
              payment_id: payment.id,
            })

            const capturedCollection = await service.retrievePaymentCollection(
              paymentCollection.id
            )

            expect(capturedCollection).toEqual(
              expect.objectContaining({
                status: "completed",
                completed_at: expect.any(Date),
              })
            )
          } finally {
            numberFormatSpy.mockRestore()
          }
        })
      })

      describe("PaymentCollection", () => {
        beforeEach(async () => {
          const repositoryManager = await MikroOrmWrapper.forkManager()

          await createPaymentCollections(repositoryManager)
          await createPaymentSessions(repositoryManager)
          await createPayments(repositoryManager)
        })

        describe("create", () => {
          it("should throw an error when required params are not passed", async () => {
            let error = await service
              .createPaymentCollections([
                {
                  amount: 200,
                } as any,
              ])
              .catch((e) => e)

            expect(error.message).toContain(
              "Value for PaymentCollection.currency_code is required, 'undefined' found"
            )

            error = await service
              .createPaymentCollections([
                {
                  currency_code: "USD",
                } as any,
              ])
              .catch((e) => e)

            // TODO: Change error thrown by Mikro for BigNumber fields
            expect(error.message).toContain(
              "Value for PaymentCollection.amount is required, 'undefined' found"
            )
          })

          it("should create a payment collection successfully", async () => {
            const [createdPaymentCollection] =
              await service.createPaymentCollections([
                { currency_code: "USD", amount: 200 },
              ])

            expect(createdPaymentCollection).toEqual(
              expect.objectContaining({
                id: expect.any(String),
                status: "not_paid",
                payment_providers: [],
                payment_sessions: [],
                payments: [],
                currency_code: "usd",
                amount: 200,
              })
            )
          })
        })

        describe("delete", () => {
          it("should delete a Payment Collection", async () => {
            let collection = await service.listPaymentCollections({
              id: ["pay-col-id-1"],
            })

            expect(collection.length).toEqual(1)

            await service.deletePaymentCollections("pay-col-id-1")

            collection = await service.listPaymentCollections({
              id: ["pay-col-id-1"],
            })

            expect(collection.length).toEqual(0)
          })
        })

        describe("retrieve", () => {
          it("should retrieve a Payment Collection", async () => {
            let collection = await service.retrievePaymentCollection(
              "pay-col-id-2"
            )

            expect(collection).toEqual(
              expect.objectContaining({
                id: "pay-col-id-2",
                amount: 200,
                currency_code: "usd",
              })
            )
          })

          it("should fail to retrieve a non existent Payment Collection", async () => {
            let error = await service
              .retrievePaymentCollection("pay-col-id-not-exists")
              .catch((e) => e)

            expect(error.message).toContain(
              "PaymentCollection with id: pay-col-id-not-exists was not found"
            )
          })
        })

        describe("list", () => {
          it("should list and count Payment Collection", async () => {
            let [collections, count] =
              await service.listAndCountPaymentCollections()

            expect(count).toEqual(3)

            expect(collections).toEqual(
              expect.arrayContaining([
                expect.objectContaining({
                  id: "pay-col-id-1",
                  amount: 100,
                  currency_code: "usd",
                }),
                expect.objectContaining({
                  id: "pay-col-id-2",
                  amount: 200,
                  currency_code: "usd",
                }),
                expect.objectContaining({
                  id: "pay-col-id-3",
                  amount: 300,
                  currency_code: "usd",
                }),
              ])
            )
          })
        })

        describe("update", () => {
          it("should update a Payment Collection", async () => {
            await service.updatePaymentCollections("pay-col-id-2", {
              currency_code: "eur",
            })

            const collection = await service.retrievePaymentCollection(
              "pay-col-id-2"
            )

            expect(collection).toEqual(
              expect.objectContaining({
                id: "pay-col-id-2",
                currency_code: "eur",
              })
            )
          })

          it("should not reset currency_code to empty string when updating other fields", async () => {
            await service.updatePaymentCollections("pay-col-id-2", {
              amount: 9,
            })

            const collection = await service.retrievePaymentCollection(
              "pay-col-id-2"
            )

            expect(collection).toEqual(
              expect.objectContaining({
                id: "pay-col-id-2",
                amount: 9,
                currency_code: "usd",
              })
            )
          })
        })

        describe("complete", () => {
          it("should complete a Payment Collection", async () => {
            await service.completePaymentCollections("pay-col-id-1")

            const collection = await service.retrievePaymentCollection(
              "pay-col-id-1"
            )

            expect(collection).toEqual(
              expect.objectContaining({
                id: "pay-col-id-1",
                completed_at: expect.any(Date),
              })
            )
          })
        })
      })

      describe("PaymentSession", () => {
        beforeEach(async () => {
          const repositoryManager = await MikroOrmWrapper.forkManager()

          await createPaymentCollections(repositoryManager)
          await createPaymentSessions(repositoryManager)
          await createPayments(repositoryManager)
        })

        describe("create", () => {
          it("should create a payment session successfully", async () => {
            await service.createPaymentSession("pay-col-id-1", {
              provider_id: "pp_system_default",
              amount: 200,
              currency_code: "usd",
              data: {},
              context: {
                customer: {
                  id: "cus-id-1",
                  email: "test@test.test.com",
                },
              },
            })

            const paymentCollection = await service.retrievePaymentCollection(
              "pay-col-id-1",
              { relations: ["payment_sessions"] }
            )

            expect(paymentCollection).toEqual(
              expect.objectContaining({
                id: "pay-col-id-1",
                status: "not_paid",
                payment_sessions: expect.arrayContaining([
                  expect.objectContaining({
                    id: expect.any(String),
                    data: {},
                    status: "pending",
                    authorized_at: null,
                    currency_code: "usd",
                    amount: 200,
                    provider_id: "pp_system_default",
                  }),
                ]),
              })
            )
          })

          it("should not authorize a session with the caller's data while the provider session is being created", async () => {
            const providerService = (service as any).paymentProviderService_

            const authorizePaymentMock = jest.spyOn(
              providerService,
              "authorizePayment"
            )

            jest
              .spyOn(providerService, "createSession")
              .mockImplementationOnce(async (_, { data }: any) => {
                await service.authorizePaymentSession(data.session_id, {})

                return { id: "new-intent", data: { id: "new-intent" } }
              })

            const session = await service.createPaymentSession("pay-col-id-1", {
              provider_id: "pp_system_default",
              amount: 1000,
              currency_code: "usd",
              data: { id: "previous-intent", custom: "value" },
            })

            expect(authorizePaymentMock).toHaveBeenCalledTimes(1)
            expect(authorizePaymentMock).toHaveBeenCalledWith(
              "pp_system_default",
              expect.objectContaining({ data: {} })
            )
            expect(session.data).toEqual({ id: "new-intent", custom: "value" })
          })

          it("should gracefully handle payment session creation fails from external provider", async () => {
            jest
              .spyOn((service as any).paymentProviderService_, "createSession")
              .mockImplementationOnce(() => {
                throw new Error("Create session error")
              })

            const deleteProviderSessionMock = jest.spyOn(
              (service as any).paymentProviderService_,
              "deleteSession"
            )

            const deletePaymentSessionMock = jest.spyOn(
              (service as any).paymentSessionService_,
              "delete"
            )

            const error = await service
              .createPaymentSession("pay-col-id-1", {
                provider_id: "pp_system_default",
                amount: 200,
                currency_code: "usd",
                data: {},
                context: {
                  customer: { id: "cus-id-1", email: "test@test.test.com" },
                },
              })
              .catch((e) => e)

            expect(deleteProviderSessionMock).toHaveBeenCalledTimes(0)
            expect(deletePaymentSessionMock).toHaveBeenCalledTimes(1)
            expect(error.message).toEqual("Create session error")
          })

          it("should gracefully handle payment session creation fails from internal failure", async () => {
            jest
              .spyOn((service as any).paymentSessionService_, "update")
              .mockImplementationOnce(() => {
                throw new Error("Update session error")
              })

            const deleteProviderSessionMock = jest.spyOn(
              (service as any).paymentProviderService_,
              "deleteSession"
            )

            const deletePaymentSessionMock = jest.spyOn(
              (service as any).paymentSessionService_,
              "delete"
            )

            const error = await service
              .createPaymentSession("pay-col-id-1", {
                provider_id: "pp_system_default",
                amount: 200,
                currency_code: "usd",
                data: {},
                context: {
                  customer: { id: "cus-id-1", email: "test@test.test.com" },
                },
              })
              .catch((e) => e)

            expect(deleteProviderSessionMock).toHaveBeenCalledTimes(1)
            expect(deletePaymentSessionMock).toHaveBeenCalledTimes(1)
            expect(error.message).toEqual("Update session error")
          })
        })

        describe("update", () => {
          it("should update a payment session successfully", async () => {
            let session = await service.createPaymentSession("pay-col-id-1", {
              provider_id: "pp_system_default",
              amount: 200,
              currency_code: "usd",
              data: {},
              context: {
                customer: { id: "cus-id-1", email: "new@test.tsst" },
              },
            })

            session = await service.updatePaymentSession({
              id: session.id,
              amount: 200,
              currency_code: "eur",
              data: {},
              context: {
                customer: { id: "cus-id-1", email: "new@test.tsst" },
              },
            })

            expect(session).toEqual(
              expect.objectContaining({
                id: expect.any(String),
                status: "pending",
                currency_code: "eur",
                amount: 200,
              })
            )
          })
        })

        describe("authorize", () => {
          it("should authorize a payment session", async () => {
            const collection = await service.createPaymentCollections({
              amount: 200,
              currency_code: "usd",
            })

            const session = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 100,
              currency_code: "usd",
              data: {},
              context: {
                customer: { id: "cus-id-1", email: "new@test.tsst" },
              },
            })

            const payment = await service.authorizePaymentSession(
              session.id,
              {}
            )

            expect(payment).toEqual(
              expect.objectContaining({
                id: expect.any(String),
                amount: 100,
                currency_code: "usd",
                provider_id: "pp_system_default",
                refunds: [],
                captures: [],
                data: {},
                deleted_at: null,
                captured_at: null,
                canceled_at: null,
                payment_collection_id: expect.any(String),
                payment_session: expect.objectContaining({
                  id: expect.any(String),
                  updated_at: expect.any(Date),
                  created_at: expect.any(Date),
                  currency_code: "usd",
                  amount: 100,
                  raw_amount: { value: "100", precision: 20 },
                  provider_id: "pp_system_default",
                  data: {},
                  status: "authorized",
                  authorized_at: expect.any(Date),
                  payment_collection_id: expect.any(String),
                }),
              })
            )
          })

          it("should auto capture payment when provider returns captured status", async () => {
            const collection = await service.createPaymentCollections({
              amount: 200,
              currency_code: "usd",
            })

            const session = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 100,
              currency_code: "usd",
              data: {},
              context: {
                customer: { id: "cus-id-1", email: "new@test.tsst" },
              },
            })

            // Mock the provider to return CAPTURED status
            const authorizePaymentMock = jest
              .spyOn(
                (service as any).paymentProviderService_,
                "authorizePayment"
              )
              .mockResolvedValueOnce({
                data: { payment_id: "external_payment_id" },
                status: "captured",
              })

            const capturePaymentMock = jest.spyOn(
              (service as any).paymentProviderService_,
              "capturePayment"
            )

            const payment = await service.authorizePaymentSession(
              session.id,
              {}
            )

            expect(authorizePaymentMock).toHaveBeenCalledTimes(1)
            expect(capturePaymentMock).not.toHaveBeenCalled()

            expect(payment).toEqual(
              expect.objectContaining({
                id: expect.any(String),
                amount: 100,
                currency_code: "usd",
                provider_id: "pp_system_default",
                captured_at: expect.any(Date),
                captures: [expect.objectContaining({})],
                payment_session: expect.objectContaining({
                  status: "authorized",
                  authorized_at: expect.any(Date),
                }),
              })
            )
          })

          it("should pass the session id in the provider context", async () => {
            const collection = await service.createPaymentCollections({
              amount: 200,
              currency_code: "usd",
            })

            const session = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 100,
              currency_code: "usd",
              data: { foo: "bar" },
            })

            const authorizePaymentMock = jest
              .spyOn(
                (service as any).paymentProviderService_,
                "authorizePayment"
              )
              .mockResolvedValueOnce({
                data: { id: "external_payment_id" },
                status: "authorized",
              })

            const payment = await service.authorizePaymentSession(
              session.id,
              {}
            )

            expect(authorizePaymentMock).toHaveBeenCalledWith(
              "pp_system_default",
              {
                data: { foo: "bar" },
                context: { idempotency_key: session.id, session_id: session.id },
              }
            )
            expect(payment.data).toEqual({ id: "external_payment_id" })

            const updatedSession = await service.retrievePaymentSession(
              session.id
            )
            expect(updatedSession.data).toEqual({
              foo: "bar",
              id: "external_payment_id",
            })
          })

          it("should return null and not create payment when provider returns pending_authorization", async () => {
            const collection = await service.createPaymentCollections({
              amount: 200,
              currency_code: "usd",
            })

            const session = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 100,
              currency_code: "usd",
              data: {},
              context: {
                customer: { id: "cus-id-1", email: "new@test.tsst" },
              },
            })

            jest
              .spyOn(
                (service as any).paymentProviderService_,
                "authorizePayment"
              )
              .mockResolvedValueOnce({
                data: { some: "data" },
                status: "pending_authorization",
              })

            const result = await service.authorizePaymentSession(
              session.id,
              {}
            )

            expect(result).toBeNull()

            // Verify session status is updated
            const updatedSession = await service.retrievePaymentSession(
              session.id
            )
            expect(updatedSession.status).toBe("pending_authorization")
            expect(updatedSession.authorized_at).toBeNull()

            // Verify no payment record was created
            const payments = await service.listPayments({
              payment_session_id: session.id,
            })
            expect(payments).toHaveLength(0)

            // Verify payment collection stays in awaiting
            const updatedCollection =
              await service.retrievePaymentCollection(collection.id)
            expect(updatedCollection.status).toBe("awaiting")
          })

          it("should create payment on re-authorization after pending_authorization when provider returns authorized", async () => {
            const collection = await service.createPaymentCollections({
              amount: 100,
              currency_code: "usd",
            })

            const session = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 100,
              currency_code: "usd",
              data: {},
              context: {
                customer: { id: "cus-id-1", email: "new@test.tsst" },
              },
            })

            // First call: provider returns pending_authorization
            const authorizeMock = jest
              .spyOn(
                (service as any).paymentProviderService_,
                "authorizePayment"
              )
              .mockResolvedValueOnce({
                data: { some: "data" },
                status: "pending_authorization",
              })

            const firstResult = await service.authorizePaymentSession(
              session.id,
              {}
            )
            expect(firstResult).toBeNull()

            // Second call: provider returns authorized (payment came through)
            authorizeMock.mockResolvedValueOnce({
              data: { payment_id: "external_id" },
              status: "authorized",
            })

            const payment = await service.authorizePaymentSession(
              session.id,
              {}
            )

            expect(payment).toEqual(
              expect.objectContaining({
                id: expect.any(String),
                amount: 100,
                currency_code: "usd",
                provider_id: "pp_system_default",
                payment_session: expect.objectContaining({
                  status: "authorized",
                  authorized_at: expect.any(Date),
                }),
              })
            )

            // Verify payment collection is now authorized
            const updatedCollection =
              await service.retrievePaymentCollection(collection.id)
            expect(updatedCollection.status).toBe("authorized")
          })

          it("should return null again when re-authorizing and provider still returns pending_authorization", async () => {
            const collection = await service.createPaymentCollections({
              amount: 100,
              currency_code: "usd",
            })

            const session = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 100,
              currency_code: "usd",
              data: {},
              context: {
                customer: { id: "cus-id-1", email: "new@test.tsst" },
              },
            })

            const authorizeMock = jest
              .spyOn(
                (service as any).paymentProviderService_,
                "authorizePayment"
              )
              .mockResolvedValue({
                data: { some: "data" },
                status: "pending_authorization",
              })

            // First call
            const result1 = await service.authorizePaymentSession(
              session.id,
              {}
            )
            expect(result1).toBeNull()

            // Second call - still pending
            const result2 = await service.authorizePaymentSession(
              session.id,
              {}
            )
            expect(result2).toBeNull()

            expect(authorizeMock).toHaveBeenCalledTimes(2)

            // Still no payment
            const payments = await service.listPayments({
              payment_session_id: session.id,
            })
            expect(payments).toHaveLength(0)
          })
        })
      })

      describe("Payment", () => {
        beforeEach(async () => {
          const repositoryManager = await MikroOrmWrapper.forkManager()

          await createPaymentCollections(repositoryManager)
          await createPaymentSessions(repositoryManager)
          await createPayments(repositoryManager)
        })

        describe("update", () => {
          it("should update a payment successfully", async () => {
            const updatedPayment = await service.updatePayment({
              id: "pay-id-1",
            })

            expect(updatedPayment).toEqual(
              expect.objectContaining({
                id: "pay-id-1",
              })
            )
          })
        })

        describe("capture", () => {
          it("should capture a payment successfully and update captured_at", async () => {
            const capturedPayment = await service.capturePayment({
              amount: 100,
              payment_id: "pay-id-1",
            })

            expect(capturedPayment).toEqual(
              expect.objectContaining({
                id: "pay-id-1",
                amount: 100,

                captures: [
                  expect.objectContaining({
                    created_by: null,
                    amount: 100,
                  }),
                ],
                captured_at: expect.any(Date),
              })
            )
          })

          it("should split a payment in two captures a payment successfully", async () => {
            await service.capturePayment({
              amount: 50,
              payment_id: "pay-id-1",
            })

            const capturedPayment = await service.capturePayment({
              amount: 50,
              payment_id: "pay-id-1",
            })

            expect(capturedPayment).toEqual(
              expect.objectContaining({
                id: "pay-id-1",
                amount: 100,

                captures: [
                  expect.objectContaining({
                    created_by: null,
                    amount: 50,
                  }),
                  expect.objectContaining({
                    created_by: null,
                    amount: 50,
                  }),
                ],
              })
            )
          })

          it("should fail to capture amount greater than authorized", async () => {
            const error = await service
              .capturePayment({
                amount: 200,
                payment_id: "pay-id-1",
              })
              .catch((e) => e)

            expect(error.message).toEqual(
              "You cannot capture more than the authorized amount substracted by what is already captured."
            )
          })

          it("should fail to capture amount greater than what is already captured", async () => {
            await service.capturePayment({
              amount: 99,
              payment_id: "pay-id-1",
            })

            const error = await service
              .capturePayment({
                amount: 2,
                payment_id: "pay-id-1",
              })
              .catch((e) => e)

            expect(error.message).toEqual(
              "You cannot capture more than the authorized amount substracted by what is already captured."
            )
          })

          it("should return payment if payment is already captured", async () => {
            await service.capturePayment({
              amount: 100,
              payment_id: "pay-id-1",
            })

            const capturedPayment = await service.capturePayment({
              amount: 100,
              payment_id: "pay-id-1",
            })

            expect(capturedPayment).toEqual(
              expect.objectContaining({
                id: "pay-id-1",
                amount: 100,
                captures: [
                  expect.objectContaining({
                    amount: 100,
                  }),
                ],
                captured_at: expect.any(Date),
              })
            )
          })

          it("should fail to capture a canceled payment", async () => {
            await service.cancelPayment("pay-id-1")

            const error = await service
              .capturePayment({
                amount: 100,
                payment_id: "pay-id-1",
              })
              .catch((e) => e)

            expect(error.message).toEqual(
              "The payment: pay-id-1 has been canceled."
            )
          })

          it("should not call provider capturePayment for auto-captured payments", async () => {
            const collection = await service.createPaymentCollections({
              amount: 200,
              currency_code: "usd",
            })

            const session = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 100,
              currency_code: "usd",
              data: {},
              context: {
                customer: { id: "cus-id-1", email: "new@test.tsst" },
              },
            })

            // Mock the provider to return CAPTURED status for auto-capture
            jest
              .spyOn(
                (service as any).paymentProviderService_,
                "authorizePayment"
              )
              .mockResolvedValueOnce({
                data: { payment_id: "external_payment_id" },
                status: "captured",
              })

            const payment = await service.authorizePaymentSession(
              session.id,
              {}
            )

            // Spy on capturePayment provider method
            const capturePaymentMock = jest.spyOn(
              (service as any).paymentProviderService_,
              "capturePayment"
            )

            // Try to capture the already auto-captured payment
            const capturedPayment = await service.capturePayment({
              amount: 100,
              payment_id: payment.id,
            })

            // Provider's capturePayment should NOT be called since it was auto-captured
            expect(capturePaymentMock).not.toHaveBeenCalled()

            // Verify data consistency
            expect(capturedPayment).toEqual(
              expect.objectContaining({
                id: payment.id,
                amount: 100,
                captured_at: expect.any(Date),
                captures: [
                  expect.objectContaining({
                    amount: 100,
                  }),
                ],
              })
            )
          })
        })

        describe("refund", () => {
          it("should refund a payments successfully", async () => {
            await service.capturePayment({
              amount: 100,
              payment_id: "pay-id-2",
            })

            const refundedPayment = await service.refundPayment({
              amount: 100,
              payment_id: "pay-id-2",
            })

            expect(refundedPayment).toEqual(
              expect.objectContaining({
                id: "pay-id-2",
                amount: 100,
                refunds: [
                  expect.objectContaining({
                    created_by: null,
                    amount: 100,
                  }),
                ],
              })
            )
          })

          it("should persist metadata passed when refunding a payment", async () => {
            await service.capturePayment({
              amount: 100,
              payment_id: "pay-id-2",
            })

            const refundedPayment = await service.refundPayment({
              amount: 100,
              payment_id: "pay-id-2",
              metadata: { reason: "customer-request", ticket_id: "42" },
            })

            expect(refundedPayment).toEqual(
              expect.objectContaining({
                id: "pay-id-2",
                refunds: [
                  expect.objectContaining({
                    amount: 100,
                    metadata: {
                      reason: "customer-request",
                      ticket_id: "42",
                    },
                  }),
                ],
              })
            )
          })

          it("should fully refund a payment through two refunds", async () => {
            await service.capturePayment({
              amount: 100,
              payment_id: "pay-id-2",
            })

            const refundedPaymentOne = await service.refundPayment({
              amount: 50,
              payment_id: "pay-id-2",
            })

            const refundedPaymentTwo = await service.refundPayment({
              amount: 50,
              payment_id: "pay-id-2",
            })

            expect(refundedPaymentOne).toEqual(
              expect.objectContaining({
                id: "pay-id-2",
                amount: 100,
                refunds: [
                  expect.objectContaining({
                    created_by: null,
                    amount: 50,
                  }),
                ],
              })
            )
            expect(refundedPaymentTwo).toEqual(
              expect.objectContaining({
                id: "pay-id-2",
                amount: 100,
                refunds: [
                  expect.objectContaining({
                    created_by: null,
                    amount: 50,
                  }),
                  expect.objectContaining({
                    created_by: null,
                    amount: 50,
                  }),
                ],
              })
            )
          })

          it("should throw if refund is greater than captured amount", async () => {
            await service.capturePayment({
              amount: 50,
              payment_id: "pay-id-1",
            })

            const error = await service
              .refundPayment({
                amount: 100,
                payment_id: "pay-id-1",
              })
              .catch((e) => e)

            expect(error.message).toEqual(
              "You cannot refund more than what is captured on the payment."
            )
          })

          it("should throw if refund amount is 0", async () => {
            await service.capturePayment({
              amount: 100,
              payment_id: "pay-id-2",
            })

            const error = await service
              .refundPayment({
                amount: 0,
                payment_id: "pay-id-2",
              })
              .catch((e) => e)

            expect(error.message).toEqual(
              "Refund amount must be greater than 0."
            )
          })

          it("should throw if refund amount is negative", async () => {
            await service.capturePayment({
              amount: 100,
              payment_id: "pay-id-2",
            })

            const error = await service
              .refundPayment({
                amount: -50,
                payment_id: "pay-id-2",
              })
              .catch((e) => e)

            expect(error.message).toEqual(
              "Refund amount must be greater than 0."
            )
          })

          it("should fully refund the captured amount when no amount is passed", async () => {
            await service.capturePayment({
              amount: 100,
              payment_id: "pay-id-2",
            })

            const refundedPayment = await service.refundPayment({
              payment_id: "pay-id-2",
            })

            expect(refundedPayment).toEqual(
              expect.objectContaining({
                id: "pay-id-2",
                amount: 100,
                refunds: [
                  expect.objectContaining({
                    amount: 100,
                  }),
                ],
              })
            )
          })

          it("should throw if total refunded amount is greater than captured amount", async () => {
            await service.capturePayment({
              amount: 100,
              payment_id: "pay-id-1",
            })

            const refundedPayment1 = await service.refundPayment({
              amount: 50,
              payment_id: "pay-id-1",
            })

            expect(refundedPayment1).toEqual(
              expect.objectContaining({
                id: "pay-id-1",
                amount: 100,
                refunds: [
                  expect.objectContaining({
                    amount: 50,
                  }),
                ],
              })
            )

            const error = await service
              .refundPayment({
                amount: 60,
                payment_id: "pay-id-1",
              })
              .catch((e) => e)

            expect(error.message).toEqual(
              "You cannot refund more than what is captured on the payment."
            )
          })

          it("should allow refund slightly exceeding captured amount within currency epsilon", async () => {
            // USD has 2 decimal digits, so epsilon = 0.01
            // Provider captures 87.957975 (sub-cent precision), user requests refund for 87.96
            // Difference is 0.002025 which is within epsilon → refund should succeed
            await service.capturePayment({
              amount: 87.957975,
              payment_id: "pay-id-1",
            })

            const refundedPayment = await service.refundPayment({
              amount: 87.96,
              payment_id: "pay-id-1",
            })

            expect(refundedPayment).toEqual(
              expect.objectContaining({
                id: "pay-id-1",
                refunds: [
                  expect.objectContaining({
                    amount: 87.96,
                  }),
                ],
              })
            )
          })

          it("should throw if refund exceeds captured amount beyond currency epsilon", async () => {
            // USD epsilon = 0.01; refunding 0.02 more than captured should still throw
            await service.capturePayment({
              amount: 87.957975,
              payment_id: "pay-id-1",
            })

            const error = await service
              .refundPayment({
                amount: 87.98,
                payment_id: "pay-id-1",
              })
              .catch((e) => e)

            expect(error.message).toEqual(
              "You cannot refund more than what is captured on the payment."
            )
          })

          it("should throw if refund exceeds captured amount by exactly one minor unit", async () => {
            await service.capturePayment({
              amount: 100,
              payment_id: "pay-id-1",
            })

            const error = await service
              .refundPayment({
                amount: 100.01,
                payment_id: "pay-id-1",
              })
              .catch((e) => e)

            expect(error.message).toEqual(
              "You cannot refund more than what is captured on the payment."
            )
          })

          describe("idempotency", () => {
            const spyOnProviderRefund = () =>
              jest.spyOn(
                (service as any).paymentProviderService_,
                "refundPayment"
              )

            const capture = () =>
              service.capturePayment({ amount: 100, payment_id: "pay-id-2" })

            const listAllRefunds = (paymentId = "pay-id-2") =>
              service.listRefunds(
                { payment_id: paymentId },
                { withDeleted: true }
              )

            it("should derive the idempotency key from the refund when the caller doesn't supply one", async () => {
              await capture()

              const refundPaymentMock = spyOnProviderRefund()

              const payment = await service.refundPayment({
                amount: 100,
                payment_id: "pay-id-2",
              })

              expect(refundPaymentMock).toHaveBeenCalledTimes(1)
              expect(refundPaymentMock.mock.calls[0][1]).toEqual(
                expect.objectContaining({
                  context: expect.objectContaining({
                    idempotency_key: payment.refunds![0].id,
                  }),
                })
              )
            })

            it("should forward a caller-supplied idempotency key to the provider", async () => {
              await capture()

              const refundPaymentMock = spyOnProviderRefund()

              await service.refundPayment({
                amount: 100,
                payment_id: "pay-id-2",
                idempotency_key: "rma_42_refund",
              })

              expect(refundPaymentMock.mock.calls[0][1]).toEqual(
                expect.objectContaining({
                  context: expect.objectContaining({
                    idempotency_key: "rma_42_refund",
                  }),
                })
              )
            })

            it("should soft-delete the refund record when the provider call fails", async () => {
              await capture()

              spyOnProviderRefund().mockRejectedValueOnce(
                new Error("provider timed out")
              )

              await expect(
                service.refundPayment({
                  amount: 100,
                  payment_id: "pay-id-2",
                })
              ).rejects.toThrow("provider timed out")

              // Invisible to every refund total, but still on record.
              expect(
                await service.listRefunds({ payment_id: "pay-id-2" })
              ).toHaveLength(0)

              const refunds = await listAllRefunds()

              expect(refunds).toHaveLength(1)
              expect(refunds[0]).toEqual(
                expect.objectContaining({
                  amount: 100,
                  deleted_at: expect.any(Date),
                })
              )
            })

            it("should not count a failed refund toward the refunded total", async () => {
              await capture()

              spyOnProviderRefund().mockRejectedValueOnce(
                new Error("provider timed out")
              )

              await expect(
                service.refundPayment({
                  amount: 100,
                  payment_id: "pay-id-2",
                })
              ).rejects.toThrow("provider timed out")

              const payment = await service.refundPayment({
                amount: 100,
                payment_id: "pay-id-2",
              })

              expect(payment.refunds).toEqual([
                expect.objectContaining({ amount: 100, deleted_at: null }),
              ])
            })

            it("should not count a failed refund in the collection's refunded amount when another refund completes before it fails", async () => {
              await capture()

              spyOnProviderRefund().mockImplementationOnce(async () => {
                await service.refundPayment({
                  amount: 50,
                  payment_id: "pay-id-2",
                })
                throw new Error("provider timed out")
              })

              await expect(
                service.refundPayment({
                  amount: 30,
                  payment_id: "pay-id-2",
                })
              ).rejects.toThrow("provider timed out")

              const collection = await service.retrievePaymentCollection(
                "pay-col-id-2"
              )

              expect(collection.refunded_amount).toEqual(50)
            })

            it("should start a new refund when retrying without an idempotency key", async () => {
              await capture()

              const refundPaymentMock = spyOnProviderRefund()
              refundPaymentMock.mockRejectedValueOnce(
                new Error("provider timed out")
              )

              await expect(
                service.refundPayment({
                  amount: 100,
                  payment_id: "pay-id-2",
                })
              ).rejects.toThrow("provider timed out")

              await service.refundPayment({
                amount: 100,
                payment_id: "pay-id-2",
              })

              // A keyless request is never matched against an earlier attempt,
              // so the retry is a separate refund with its own key.
              expect(refundPaymentMock).toHaveBeenCalledTimes(2)
              expect(
                refundPaymentMock.mock.calls[1][1].context.idempotency_key
              ).not.toEqual(
                refundPaymentMock.mock.calls[0][1].context.idempotency_key
              )
              expect(await listAllRefunds()).toHaveLength(2)
              expect(
                await service.listRefunds({ payment_id: "pay-id-2" })
              ).toHaveLength(1)
            })

            it("should reuse the caller-supplied idempotency key when retrying a failed refund", async () => {
              await capture()

              const refundPaymentMock = spyOnProviderRefund()
              refundPaymentMock.mockRejectedValueOnce(
                new Error("provider timed out")
              )

              const input = {
                amount: 100,
                payment_id: "pay-id-2",
                idempotency_key: "rma_42_refund",
              }

              await expect(service.refundPayment(input)).rejects.toThrow(
                "provider timed out"
              )

              await service.refundPayment(input)

              expect(refundPaymentMock).toHaveBeenCalledTimes(2)
              expect(
                refundPaymentMock.mock.calls.map(
                  (call) => call[1].context.idempotency_key
                )
              ).toEqual(["rma_42_refund", "rma_42_refund"])
            })

            it("should not create a second refund when retrying with the same caller-supplied key", async () => {
              await capture()

              spyOnProviderRefund().mockRejectedValueOnce(
                new Error("provider timed out")
              )

              const input = {
                amount: 100,
                payment_id: "pay-id-2",
                idempotency_key: "rma_42_refund",
              }

              await expect(service.refundPayment(input)).rejects.toThrow(
                "provider timed out"
              )

              const payment = await service.refundPayment(input)

              expect(payment.refunds).toHaveLength(1)

              const refunds = await listAllRefunds()

              expect(refunds).toHaveLength(1)
              expect(refunds[0]).toEqual(
                expect.objectContaining({ deleted_at: null })
              )
            })

            it("should not call the provider twice for a refund that already succeeded under the same key", async () => {
              await capture()

              const refundPaymentMock = spyOnProviderRefund()

              const input = {
                amount: 50,
                payment_id: "pay-id-2",
                idempotency_key: "rma_42_refund",
              }

              await service.refundPayment(input)
              const payment = await service.refundPayment(input)

              expect(refundPaymentMock).toHaveBeenCalledTimes(1)
              expect(payment.refunds).toHaveLength(1)
            })

            it.each([100, 25])(
              "should update the collection's refunded amount when replaying a succeeded refund of %s whose collection update failed",
              async (amount) => {
                await capture()

                const refundPaymentMock = spyOnProviderRefund()
                jest
                  .spyOn((service as any).paymentCollectionService_, "update")
                  .mockRejectedValueOnce(new Error("collection update failed"))

                const input = {
                  amount,
                  payment_id: "pay-id-2",
                  idempotency_key: "rma_42_refund",
                }

                await expect(service.refundPayment(input)).rejects.toThrow(
                  "collection update failed"
                )

                const payment = await service.refundPayment(input)

                expect(refundPaymentMock).toHaveBeenCalledTimes(1)
                expect(payment.refunds).toEqual([
                  expect.objectContaining({ amount, status: "succeeded" }),
                ])

                const collection = await service.retrievePaymentCollection(
                  "pay-col-id-2"
                )

                expect(collection.refunded_amount).toEqual(amount)
              }
            )

            it("should not let a resumed refund exceed the captured amount", async () => {
              await capture()

              spyOnProviderRefund().mockRejectedValueOnce(
                new Error("provider timed out")
              )

              await expect(
                service.refundPayment({ amount: 50, payment_id: "pay-id-2" })
              ).rejects.toThrow("provider timed out")

              await service.refundPayment({
                amount: 100,
                payment_id: "pay-id-2",
              })

              // Resuming the failed 50 would put 150 against 100 captured.
              await expect(
                service.refundPayment({ amount: 50, payment_id: "pay-id-2" })
              ).rejects.toThrow(
                "You cannot refund more than what is captured on the payment."
              )

              const live = await service.listRefunds({
                payment_id: "pay-id-2",
              })
              expect(live).toHaveLength(1)
              expect(live[0].amount).toEqual(100)
            })

            it("should not let a resumed refund exceed the captured amount with a caller key", async () => {
              await capture()

              spyOnProviderRefund().mockRejectedValueOnce(
                new Error("provider timed out")
              )

              await expect(
                service.refundPayment({
                  amount: 50,
                  payment_id: "pay-id-2",
                  idempotency_key: "rma_1_refund",
                })
              ).rejects.toThrow("provider timed out")

              await service.refundPayment({
                amount: 100,
                payment_id: "pay-id-2",
                idempotency_key: "rma_2_refund",
              })

              await expect(
                service.refundPayment({
                  amount: 50,
                  payment_id: "pay-id-2",
                  idempotency_key: "rma_1_refund",
                })
              ).rejects.toThrow(
                "You cannot refund more than what is captured on the payment."
              )
            })

            it("should not let an unrelated refund take over a failed one", async () => {
              await capture()

              spyOnProviderRefund().mockRejectedValueOnce(
                new Error("provider timed out")
              )

              await expect(
                service.refundPayment({
                  amount: 30,
                  payment_id: "pay-id-2",
                  note: "old attempt",
                })
              ).rejects.toThrow("provider timed out")

              const payment = await service.refundPayment({
                amount: 30,
                payment_id: "pay-id-2",
                note: "new unrelated refund",
              })

              expect(payment.refunds).toEqual([
                expect.objectContaining({
                  amount: 30,
                  note: "new unrelated refund",
                }),
              ])

              // The old attempt is left behind, not adopted.
              const all = await listAllRefunds()
              expect(all).toHaveLength(2)
            })

            it("should not resume a failed refund even when the request is identical", async () => {
              await capture()

              const refundPaymentMock = spyOnProviderRefund()
              refundPaymentMock.mockRejectedValueOnce(
                new Error("provider timed out")
              )

              const input = {
                amount: 30,
                payment_id: "pay-id-2",
                note: "same request",
              }

              await expect(service.refundPayment(input)).rejects.toThrow(
                "provider timed out"
              )

              await service.refundPayment(input)

              // Two identical requests are indistinguishable from one request
              // sent twice, so resuming is only ever driven by an explicit key.
              expect(await listAllRefunds()).toHaveLength(2)
              expect(
                refundPaymentMock.mock.calls[1][1].context.idempotency_key
              ).not.toEqual(
                refundPaymentMock.mock.calls[0][1].context.idempotency_key
              )
            })

            it("should reject a replay while the first attempt is still in flight", async () => {
              await capture()

              let releaseProvider: () => void
              const providerCall = new Promise<void>((resolve) => {
                releaseProvider = resolve
              })

              spyOnProviderRefund().mockImplementationOnce(async () => {
                await providerCall
                throw new Error("provider timed out")
              })

              const input = {
                amount: 50,
                payment_id: "pay-id-2",
                idempotency_key: "rma_42_refund",
              }

              const first = service.refundPayment(input).catch((e) => e)

              // The row is committed before the provider is called, so the
              // replay below sees an attempt whose outcome isn't known yet.
              await new Promise((resolve) => setTimeout(resolve, 100))

              await expect(service.refundPayment(input)).rejects.toThrow(
                "is still in progress"
              )

              releaseProvider!()
              await first

              expect(
                await service.listRefunds({ payment_id: "pay-id-2" })
              ).toHaveLength(0)
            })

            it("should treat refunds with different idempotency keys as distinct", async () => {
              await capture()

              await service.refundPayment({
                amount: 40,
                payment_id: "pay-id-2",
                idempotency_key: "rma_1_refund",
              })

              const payment = await service.refundPayment({
                amount: 60,
                payment_id: "pay-id-2",
                idempotency_key: "rma_2_refund",
              })

              expect(payment.refunds).toHaveLength(2)
            })
          })
        })

        describe("cancel", () => {
          it("should cancel a payment", async () => {
            const payment = await service.cancelPayment("pay-id-2")

            expect(payment).toEqual(
              expect.objectContaining({
                id: "pay-id-2",
                canceled_at: expect.any(Date),
              })
            )
          })

          it("should persist the data returned by the payment provider on cancel", async () => {
            const providerData = { canceled: true, provider_cancel_id: "ext-cancel-123" }

            jest
              .spyOn(
                (service as any).paymentProviderService_,
                "cancelPayment"
              )
              .mockResolvedValueOnce({ data: providerData })

            const payment = await service.cancelPayment("pay-id-2")

            expect(payment).toEqual(
              expect.objectContaining({
                id: "pay-id-2",
                canceled_at: expect.any(Date),
                data: providerData,
              })
            )
          })

          // TODO: revisit when totals are implemented
          // it("should throw if trying to cancel a captured payment", async () => {
          //   await service.capturePayment({ payment_id: "pay-id-2", amount: 100 })
          //
          //   const error = await service
          //     .cancelPayment("pay-id-2")
          //     .catch((e) => e.message)
          //
          //   expect(error).toEqual(
          //     "Cannot cancel a payment: pay-id-2 that has been captured."
          //   )
          // })
        })

        describe("concurrency", () => {
          it("should authorize, capture and refund multiple payment sessions", async () => {
            const collection = await service.createPaymentCollections({
              amount: 500,
              currency_code: "usd",
            })

            const session1 = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 120,
              currency_code: "usd",
              data: {},
            })

            const session2 = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 180,
              currency_code: "usd",
              data: {},
            })

            const session3 = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 200,
              currency_code: "usd",
              data: {},
            })

            const session4 = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 500,
              currency_code: "eur",
              data: {},
            })

            // authorize
            const [payment1, payment2, payment3, payment4] = await promiseAll([
              service.authorizePaymentSession(session1.id, {}),
              service.authorizePaymentSession(session2.id, {}),
              service.authorizePaymentSession(session3.id, {}),
              service.authorizePaymentSession(session4.id, {}),
            ])

            // capture
            await promiseAll([
              service.capturePayment({
                amount: 60,
                payment_id: payment1.id,
              }),
              service.capturePayment({
                amount: 60,
                payment_id: payment1.id,
              }),
              service.capturePayment({
                amount: 180,
                payment_id: payment2.id,
              }),
              service.capturePayment({
                amount: 100,
                payment_id: payment3.id,
              }),
              service.capturePayment({
                amount: 40,
                payment_id: payment3.id,
              }),
              service.capturePayment({
                amount: 60,
                payment_id: payment3.id,
              }),
              service.capturePayment({
                amount: 200,
                payment_id: payment4.id,
              }),
              service.capturePayment({
                amount: 200,
                payment_id: payment4.id,
              }),
              service.capturePayment({
                amount: 100,
                payment_id: payment4.id,
              }),
            ])

            // refund
            await promiseAll([
              service.refundPayment({
                amount: 70,
                payment_id: payment1.id,
              }),
              service.refundPayment({
                amount: 50,
                payment_id: payment1.id,
              }),
              service.refundPayment({
                amount: 180,
                payment_id: payment2.id,
              }),
              service.refundPayment({
                amount: 100,
                payment_id: payment3.id,
              }),
              service.refundPayment({
                amount: 40,
                payment_id: payment3.id,
              }),
              service.refundPayment({
                amount: 60,
                payment_id: payment3.id,
              }),
              service.refundPayment({
                amount: 400,
                payment_id: payment4.id,
              }),
              service.refundPayment({
                amount: 99,
                payment_id: payment4.id,
              }),
            ])

            expect(payment1).toEqual(
              expect.objectContaining({
                amount: 120,
                currency_code: "usd",
                provider_id: "pp_system_default",
                payment_session: expect.objectContaining({
                  currency_code: "usd",
                  amount: 120,
                  raw_amount: { value: "120", precision: 20 },
                  provider_id: "pp_system_default",
                  status: "authorized",
                  authorized_at: expect.any(Date),
                }),
              })
            )

            expect(payment2).toEqual(
              expect.objectContaining({
                amount: 180,
                currency_code: "usd",
                provider_id: "pp_system_default",
                payment_session: expect.objectContaining({
                  currency_code: "usd",
                  amount: 180,
                  raw_amount: { value: "180", precision: 20 },
                  provider_id: "pp_system_default",
                  status: "authorized",
                  authorized_at: expect.any(Date),
                }),
              })
            )

            expect(payment3).toEqual(
              expect.objectContaining({
                amount: 200,
                currency_code: "usd",
                provider_id: "pp_system_default",
                payment_session: expect.objectContaining({
                  currency_code: "usd",
                  amount: 200,
                  raw_amount: { value: "200", precision: 20 },
                  provider_id: "pp_system_default",
                  status: "authorized",
                  authorized_at: expect.any(Date),
                }),
              })
            )

            expect(payment4).toEqual(
              expect.objectContaining({
                amount: 500,
                currency_code: "eur",
                provider_id: "pp_system_default",
                payment_session: expect.objectContaining({
                  currency_code: "eur",
                  amount: 500,
                  raw_amount: { value: "500", precision: 20 },
                  provider_id: "pp_system_default",
                  status: "authorized",
                  authorized_at: expect.any(Date),
                }),
              })
            )

            const finalCollection = (
              await service.listPaymentCollections({
                id: collection.id,
              })
            )[0]

            expect(finalCollection).toEqual(
              expect.objectContaining({
                status: "completed",
                amount: 500,
                authorized_amount: 1000,
                captured_amount: 1000,
                refunded_amount: 999,
              })
            )
          })

          it("should not allow concurrent captures to exceed the authorized amount", async () => {
            const collection = await service.createPaymentCollections({
              amount: 500,
              currency_code: "usd",
            })

            const session = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 500,
              currency_code: "usd",
              data: {},
            })

            const payment = await service.authorizePaymentSession(session.id, {})

            // Two concurrent captures that each pass the guard in isolation
            // (500 - 0 = 500 remaining seen by both) but together capture 600.
            const outcomes = await promiseAll([
              service
                .capturePayment({ amount: 300, payment_id: payment.id })
                .then(() => "ok", () => "threw"),
              service
                .capturePayment({ amount: 300, payment_id: payment.id })
                .then(() => "ok", () => "threw"),
            ])

            // Exactly one capture is admitted; the other is rejected by the guard.
            expect(outcomes.filter((o) => o === "threw")).toHaveLength(1)

            const [finalCollection] = await service.listPaymentCollections({
              id: collection.id,
            })

            expect(finalCollection.captured_amount).toBe(300)
          })

          it("should not allow concurrent refunds to exceed the captured amount", async () => {
            const collection = await service.createPaymentCollections({
              amount: 500,
              currency_code: "usd",
            })

            const session = await service.createPaymentSession(collection.id, {
              provider_id: "pp_system_default",
              amount: 500,
              currency_code: "usd",
              data: {},
            })

            const payment = await service.authorizePaymentSession(session.id, {})

            await service.capturePayment({ amount: 500, payment_id: payment.id })

            // Two concurrent refunds that each pass the guard in isolation
            // (500 captured, 0 refunded seen by both) but together refund 600.
            const outcomes = await promiseAll([
              service
                .refundPayment({ amount: 300, payment_id: payment.id })
                .then(() => "ok", () => "threw"),
              service
                .refundPayment({ amount: 300, payment_id: payment.id })
                .then(() => "ok", () => "threw"),
            ])

            // Exactly one refund is admitted; the other is rejected by the guard.
            expect(outcomes.filter((o) => o === "threw")).toHaveLength(1)

            const [finalCollection] = await service.listPaymentCollections({
              id: collection.id,
            })

            expect(finalCollection.refunded_amount).toBe(300)
          })
        })
      })

      describe("AccountHolder", () => {
        describe("create", () => {
          it("scopes the provider idempotency key to the provider", async () => {
            const createAccountHolderMock = jest.spyOn(
              (service as any).paymentProviderService_,
              "createAccountHolder"
            )

            await service.createAccountHolder({
              provider_id: "pp_system_default",
              context: {
                customer: { id: "cus_scoped", email: "scoped@example.com" },
              },
            })

            expect(createAccountHolderMock).toHaveBeenCalledWith(
              "pp_system_default",
              {
                context: expect.objectContaining({
                  idempotency_key: "pp_system_default:cus_scoped",
                }),
              }
            )
          })

          it("returns the existing account holder when one already exists for the provider and external id", async () => {
            const input = {
              provider_id: "pp_system_default",
              context: {
                customer: { id: "cus_existing", email: "test@example.com" },
              },
            }

            const first = await service.createAccountHolder(input)
            const second = await service.createAccountHolder(input)

            expect(second).toEqual(
              expect.objectContaining({
                id: first.id,
                provider_id: "pp_system_default",
                external_id: "cus_existing",
              })
            )
            expect(await service.listAccountHolders({})).toHaveLength(1)
          })

          it("creates a single account holder when called concurrently for the same customer", async () => {
            const input = {
              provider_id: "pp_system_default",
              context: {
                customer: { id: "cus_concurrent", email: "test@example.com" },
              },
            }

            const results = await Promise.all([
              service.createAccountHolder(input),
              service.createAccountHolder(input),
            ])

            const accountHolders = await service.listAccountHolders({})
            expect(accountHolders).toHaveLength(1)
            expect(results.map((r) => r.id)).toEqual([
              accountHolders[0].id,
              accountHolders[0].id,
            ])
          })
        })

        describe("replace", () => {
          it("replaces the account holder in the provider and keeps its id", async () => {
            const accountHolder = await service.createAccountHolder({
              provider_id: "pp_system_default",
              context: {
                customer: { id: "cus_copied", email: "old@example.com" },
              },
            })

            const replaced = await service.replaceAccountHolder({
              id: accountHolder.id,
              provider_id: "pp_system_default",
              context: {
                customer: { id: "cus_123", email: "new@example.com" },
              },
            })

            expect(replaced).toEqual(
              expect.objectContaining({
                id: accountHolder.id,
                external_id: "cus_123",
                email: "new@example.com",
              })
            )
            expect(await service.listAccountHolders({})).toEqual([
              expect.objectContaining({
                id: accountHolder.id,
                external_id: "cus_123",
              }),
            ])
          })
        })
      })

      describe("getWebhookActionAndData", () => {
        it("resolves the provider when given a bare provider identifier", async () => {
          const result = await service.getWebhookActionAndData({
            provider: "system_default",
            payload: { data: {}, rawData: Buffer.from(""), headers: {} },
          })

          expect(result).toEqual({ action: PaymentActions.NOT_SUPPORTED })
        })

        it("resolves the provider when already given a pp_-prefixed provider id", async () => {
          const result = await service.getWebhookActionAndData({
            provider: "pp_system_default",
            payload: { data: {}, rawData: Buffer.from(""), headers: {} },
          })

          expect(result).toEqual({ action: PaymentActions.NOT_SUPPORTED })
        })
      })
    })
  },
})
