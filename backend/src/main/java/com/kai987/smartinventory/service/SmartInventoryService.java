package com.kai987.smartinventory.service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.locks.ReentrantReadWriteLock;

import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import com.kai987.smartinventory.domain.InventoryManager;
import com.kai987.smartinventory.domain.Order;
import com.kai987.smartinventory.domain.OrderManager;
import com.kai987.smartinventory.domain.OrderIdempotency;
import com.kai987.smartinventory.domain.Product;
import com.kai987.smartinventory.domain.Role;
import com.kai987.smartinventory.domain.User;
import com.kai987.smartinventory.persistence.CsvFileManager;
import com.kai987.smartinventory.persistence.PersistenceException;
import com.kai987.smartinventory.persistence.ProductImageStore;
import com.kai987.smartinventory.web.error.DomainException;
import com.kai987.smartinventory.web.error.ErrorCode;

@Service
public class SmartInventoryService {
    private final CsvFileManager files;
    private final PasswordEncoder passwordEncoder;
    private final ProductImageStore images;
    private final InventoryManager inventory = new InventoryManager();
    private final OrderManager orders = new OrderManager(inventory);
    private final Map<String, User> users = new LinkedHashMap<>();
    private final ReentrantReadWriteLock stateLock = new ReentrantReadWriteLock(true);

    public SmartInventoryService(CsvFileManager files, PasswordEncoder passwordEncoder) {
        this.files = files;
        this.passwordEncoder = passwordEncoder;
        this.images = new ProductImageStore(files.getDataDirectory());
        List<User> loadedUsers = files.loadUsers(passwordEncoder);
        List<Product> loadedProducts = files.loadProducts();
        inventory.setProducts(loadedProducts);
        orders.setOrders(files.loadOrders(inventory));
        loadedUsers.forEach(user -> users.put(normalize(user.getUsername()), user));
    }

    public Optional<User> findUser(String username) {
        stateLock.readLock().lock();
        try {
            return Optional.ofNullable(users.get(normalize(username)));
        } finally {
            stateLock.readLock().unlock();
        }
    }

    public User register(String username, String rawPassword) {
        stateLock.writeLock().lock();
        try {
            if (!User.isValidUsername(username) || !User.isValidRawPassword(rawPassword)) {
                throw new DomainException(ErrorCode.VALIDATION_ERROR);
            }
            String key = normalize(username);
            if (users.containsKey(key)) {
                throw new DomainException(ErrorCode.USERNAME_EXISTS);
            }
            User user = new User(username, passwordEncoder.encode(rawPassword), Role.CUSTOMER);
            users.put(key, user);
            try {
                files.saveUsers(new ArrayList<>(users.values()));
            } catch (PersistenceException exception) {
                users.remove(key);
                throw exception;
            }
            return user;
        } finally {
            stateLock.writeLock().unlock();
        }
    }

    public List<Product> listProducts(String query, boolean inStockOnly) {
        stateLock.readLock().lock();
        try {
            List<Product> source = query == null || query.isBlank()
                    ? inventory.getProducts() : inventory.search(query);
            return source.stream().filter(product -> !inStockOnly || product.getStock() > 0).toList();
        } finally {
            stateLock.readLock().unlock();
        }
    }

    public Product getProduct(String id) {
        stateLock.readLock().lock();
        try {
            Product product = inventory.findProductById(id);
            if (product == null) {
                throw new DomainException(ErrorCode.PRODUCT_NOT_FOUND);
            }
            return product;
        } finally {
            stateLock.readLock().unlock();
        }
    }

    public Product addProduct(String id, String name, String priceYen, int stock,
            double weightKg) {
        return addProduct(id, name, priceYen, stock, weightKg, null, null);
    }

    public Product addProduct(String id, String name, String priceYen, int stock,
            double weightKg, String nameJa, String nameZh) {
        return addProduct(id, name, priceYen, stock, weightKg, nameJa, nameZh, null, null);
    }

    public Product addProduct(String id, String name, String priceYen, int stock,
            double weightKg, String nameJa, String nameZh, String category, String imageUrl) {
        stateLock.writeLock().lock();
        try {
            long parsedPrice = parsePrice(priceYen);
            images.requireExisting(imageUrl);
            Product product;
            try {
                product = new Product(id, name.trim(), parsedPrice, stock, weightKg, nameJa, nameZh, category, imageUrl);
            } catch (IllegalArgumentException exception) {
                throw new DomainException(ErrorCode.VALIDATION_ERROR);
            }
            if (!inventory.addProduct(product)) {
                throw new DomainException(ErrorCode.PRODUCT_EXISTS);
            }
            try {
                files.saveProducts(inventory.getProducts());
            } catch (PersistenceException exception) {
                inventory.removeProduct(id);
                throw exception;
            }
            return inventory.findProductById(id);
        } finally {
            stateLock.writeLock().unlock();
        }
    }

    public Product updateNames(String id, String name, String nameJa, String nameZh) {
        stateLock.writeLock().lock();
        try {
            Product current = inventory.findProductById(id);
            if (current == null) throw new DomainException(ErrorCode.PRODUCT_NOT_FOUND);
            Product replacement;
            try {
                replacement = new Product(id, name.trim(), current.getPriceYen(), current.getStock(),
                        current.getWeightKg(), nameJa, nameZh, current.getCategory(), current.getImageUrl());
            } catch (IllegalArgumentException exception) {
                throw new DomainException(ErrorCode.VALIDATION_ERROR);
            }
            inventory.replaceProduct(replacement);
            try {
                files.saveProducts(inventory.getProducts());
            } catch (PersistenceException exception) {
                inventory.replaceProduct(current);
                throw exception;
            }
            return inventory.findProductById(id);
        } finally {
            stateLock.writeLock().unlock();
        }
    }

    public Product updateDetails(String id, String name, String nameJa, String nameZh, String category,
            boolean imageUrlPresent, String imageUrl) {
        stateLock.writeLock().lock();
        try {
            Product current = inventory.findProductById(id);
            if (current == null) throw new DomainException(ErrorCode.PRODUCT_NOT_FOUND);
            Product replacement;
            String nextImage = imageUrlPresent ? imageUrl : current.getImageUrl();
            images.requireExisting(nextImage);
            try {
                if (!Product.isValidCategory(category)) throw new IllegalArgumentException("Invalid product category.");
                replacement = new Product(id, name.trim(), current.getPriceYen(), current.getStock(),
                        current.getWeightKg(), nameJa, nameZh, category, nextImage);
            } catch (IllegalArgumentException exception) { throw new DomainException(ErrorCode.VALIDATION_ERROR); }
            inventory.replaceProduct(replacement);
            try { files.saveProducts(inventory.getProducts()); }
            catch (PersistenceException exception) { inventory.replaceProduct(current); throw exception; }
            return inventory.findProductById(id);
        } finally { stateLock.writeLock().unlock(); }
    }

    public String uploadProductImage(java.io.InputStream input, String mime, long length) {
        return images.save(input, mime, length);
    }

    public ProductImageStore.Image productImage(String filename) { return images.read(filename); }

    public Product updateStock(String id, int stock) {
        return updateStock(id, stock, null);
    }

    public Product updateStock(String id, int stock, Integer expectedStock) {
        stateLock.writeLock().lock();
        try {
            Product current = inventory.findProductById(id);
            if (current == null) {
                throw new DomainException(ErrorCode.PRODUCT_NOT_FOUND);
            }
            if (stock < 0) {
                throw new DomainException(ErrorCode.VALIDATION_ERROR);
            }
            int previousStock = current.getStock();
            if (expectedStock != null && expectedStock != previousStock) {
                throw new DomainException(ErrorCode.STOCK_CONFLICT);
            }
            inventory.updateStock(id, stock);
            try {
                files.saveProducts(inventory.getProducts());
            } catch (PersistenceException exception) {
                inventory.updateStock(id, previousStock);
                throw exception;
            }
            return inventory.findProductById(id);
        } finally {
            stateLock.writeLock().unlock();
        }
    }

    public void deleteProduct(String id) {
        stateLock.writeLock().lock();
        try {
            List<Product> previous = inventory.getProducts();
            if (!inventory.removeProduct(id)) {
                throw new DomainException(ErrorCode.PRODUCT_NOT_FOUND);
            }
            try {
                files.saveProducts(inventory.getProducts());
            } catch (PersistenceException exception) {
                inventory.setProducts(previous);
                throw exception;
            }
        } finally {
            stateLock.writeLock().unlock();
        }
    }

    public Order createOrder(String customerName, List<OrderManager.RequestedItem> requestedItems) {
        return createOrder(customerName, requestedItems, null);
    }

    public Order createOrder(String customerName, List<OrderManager.RequestedItem> requestedItems,
            String idempotencyKey) {
        String keyedId = OrderIdempotency.orderId(customerName, idempotencyKey);
        stateLock.writeLock().lock();
        try {
            if (keyedId != null) {
                var quantities = OrderIdempotency.quantities(requestedItems);
                var existing = orders.getOrders().stream()
                        .filter(order -> order.getOrderId().equals(keyedId)).findFirst();
                if (existing.isPresent()) {
                    if (!OrderIdempotency.matches(existing.get(), customerName, quantities)) {
                        throw new DomainException(ErrorCode.IDEMPOTENCY_CONFLICT);
                    }
                    return existing.get();
                }
            }
            Map<String, Integer> previousStocks = inventory.snapshotStocks();
            Order order = keyedId == null ? orders.createOrderOrThrow(customerName, requestedItems)
                    : orders.createOrderOrThrow(customerName, requestedItems, keyedId);
            try {
                files.saveProductsAndOrders(inventory.getProducts(), orders.getOrders());
            } catch (PersistenceException exception) {
                inventory.restoreStocks(previousStocks);
                orders.removeOrder(order.getOrderId());
                throw exception;
            }
            return order;
        } finally {
            stateLock.writeLock().unlock();
        }
    }

    public List<Order> ordersForCustomer(String username) {
        return customerOrders(username, 0, Integer.MAX_VALUE, false).items();
    }

    public OrderManager.Window customerOrders(String username, int offset, int limit, boolean descending) {
        return orderWindow(order -> order.getCustomerName().equalsIgnoreCase(username), offset, limit, descending);
    }

    public List<Order> allOrders(String filter) {
        return adminOrders(filter, 0, Integer.MAX_VALUE, false).items();
    }

    public OrderManager.Window adminOrders(String filter, int offset, int limit, boolean descending) {
        String keyword = normalize(filter).trim();
        return orderWindow(keyword.isEmpty() ? null : order -> normalize(order.getCustomerName()).contains(keyword),
                offset, limit, descending);
    }

    private OrderManager.Window orderWindow(java.util.function.Predicate<Order> matches,
            int offset, int limit, boolean descending) {
        stateLock.readLock().lock();
        try {
            return orders.window(matches, offset, limit, descending);
        } finally {
            stateLock.readLock().unlock();
        }
    }

    public StateSnapshot snapshot() {
        stateLock.readLock().lock();
        try {
            return new StateSnapshot(inventory.getProducts(), orders.orderCount(),
                    List.copyOf(users.values()));
        } finally {
            stateLock.readLock().unlock();
        }
    }

    private long parsePrice(String value) {
        if (value == null || !value.matches("[1-9]\\d*")) {
            throw new DomainException(ErrorCode.VALIDATION_ERROR, "Price must be a positive integer.");
        }
        try {
            return Long.parseLong(value);
        } catch (NumberFormatException exception) {
            throw new DomainException(ErrorCode.VALIDATION_ERROR, "Price is outside the supported range.");
        }
    }

    private String normalize(String value) {
        return value == null ? "" : value.toLowerCase(Locale.ROOT);
    }

    public record StateSnapshot(List<Product> products, int orderCount, List<User> users) {
        public StateSnapshot {
            products = List.copyOf(products);
            users = List.copyOf(users);
        }
    }
}
