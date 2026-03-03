// Creator metadata registry that stores only pricing hashes.
program creator_registry_xwnxp.aleo {
    @noupgrade
    async constructor() {}

    mapping creators: address => bool;
    mapping subscription_price_hashes: address => field;
    mapping content_price_hashes: field => field;

    async transition register_creator() -> Future {
        return finalize_register_creator(self.caller);
    }

    async function finalize_register_creator(public creator: address) {
        let already_registered: bool = creators.get_or_use(creator, false);
        assert_eq(already_registered, false);
        creators.set(creator, true);
    }

    async transition set_subscription_price(public price_hash: field) -> Future {
        return finalize_set_subscription_price(self.caller, price_hash);
    }

    async function finalize_set_subscription_price(public creator: address, public price_hash: field) {
        let is_registered: bool = creators.get_or_use(creator, false);
        assert_eq(is_registered, true);
        subscription_price_hashes.set(creator, price_hash);
    }

    async transition register_content(public content_id: field, public price_hash: field) -> Future {
        return finalize_register_content(self.caller, content_id, price_hash);
    }

    async function finalize_register_content(public creator: address, public content_id: field, public price_hash: field) {
        let is_registered: bool = creators.get_or_use(creator, false);
        assert_eq(is_registered, true);
        content_price_hashes.set(content_id, price_hash);
    }
}
