import credits.aleo;

program sub_pay_xwnxp.aleo {
    record Subscription {
        owner: address,
        creator_id: field,
        expiry: field,
    }

    // pay_and_subscribe transfers `price` microcredits from caller to `creator_address`,
    // then mints a private Subscription record proving ownership.
    async transition pay_and_subscribe(
        public creator_id: field,
        public creator_address: address,
        public price: u64,
    ) -> (Subscription, Future) {
        let fut: Future = credits.aleo/transfer_public(creator_address, price);
        return (
            Subscription {
                owner: self.signer,
                creator_id: creator_id,
                expiry: 0field,
            },
            finalize_pay_and_subscribe(fut),
        );
    }

    async function finalize_pay_and_subscribe(f: Future) {
        f.await();
    }

    transition prove_subscription(subscription: Subscription, public creator_id: field) -> bool {
        assert_eq(subscription.owner, self.signer);
        assert_eq(subscription.creator_id, creator_id);
        return true;
    }
}
